import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { owner } from './browser-owner.ts';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, prepare, activate, rollback } from '../src/lib/server/publication.ts';
import type { Fields } from '../src/lib/content.ts';
import { change } from '../src/lib/server/records.ts';
import { reindex } from '../src/lib/server/publication.ts';
import { mkdir } from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 120000
});
const { page, close } = await owner(browser);
const shots = process.env.TEST_SHOTS;
async function shot(name: string) {
  if (!shots) return;
  assert.ok(isAbsolute(shots));
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: join(shots, name + '.png') });
}
const e = expect.configure({ timeout: 40000 });
page.setDefaultTimeout(20000);
page.on('pageerror', (err) => console.log('client', err.message));
const button = (name: string) => page.getByRole('button', { name, exact: true });
const read = async (key: string) =>
  (await db.query('select * from content_items where source_key=$1', [key])).rows[0];
const strip = (x: Fields) => JSON.parse(JSON.stringify(x, (k, v) => (k === '_key' ? undefined : v)));
const initial = await transaction(state);
const content = async (id: string, l: string) => {
  const o = (
    await db.query(
      'select payload from release_outputs join activations using(release_id) join active_release using(generation) where document_id=$1 and locale=$2',
      [id, l]
    )
  ).rows[0].payload;
  const r = await fetch(site + '/api/pages/' + o.slug + '?lang=' + l);
  assert.ok(r.ok, 'website ' + r.status);
  return r.json();
};

const edit = async (key: string, fn: (d: Fields) => void) => {
  const x = await read(key);
  fn(x.draft);
  return transaction(async (c) => {
    const next = await change(c, x, x.draft);
    await reindex(c, next);
    return next;
  });
};
const publish = async (...docs: Fields[]) =>
  transaction(async (c) => {
    const id = await prepare(
      c,
      docs.map((x) => ({ id: x.id, version: x.version }))
    );
    await activate(c, id);
    return id;
  });
const back = async (id = initial.release_id) =>
  transaction(async (c) => rollback(c, id, (await state(c)).generation));
import { samples } from './samples.ts';
import { localize } from '../src/lib/content.ts';
const open = async (x: Fields, s: Fields) => {
  await page.goto('/seiten?id=' + x.id + '&section=' + s.id);
  const node = page.locator('#section-' + s.id);
  await e(node.getByLabel('Überschrift', { exact: true }).first()).toBeVisible();
  return node;
};
const save = async () => {
  await button('Speichern').click();
  await e(page.locator('.desk [role=status]')).toHaveText('Entwurf gespeichert');
};
try {
  const example = await read('sections'),
    hobby = await read('hobbies'),
    project = await read('spatial-elements');
  const groups = project.draft.sections.filter((x: Fields) => x.type === 'videoChapters');
  const draft = await open(project, groups[0]);
  await draft.locator('.entry-row').nth(1).click();
  const time = draft.getByLabel(/Start · Sekunden/);
  await time.fill('0:00');
  await time.press('Tab');
  await e(draft.getByText(/Start muss/)).toBeVisible();
  await time.fill('0:26');
  await time.press('Tab');
  await e(draft.getByText(/Start muss/)).toHaveCount(0);
  await page.reload();
  const actual = await content(project.id, 'de');
  const web = await page.context().newPage();
  await web.emulateMedia({ reducedMotion: 'reduce' });
  // Observe currentTime assignments in the real renderer, independent of the video provider.
  await web.addInitScript(() => {
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
      get() {
        return +(this.dataset.seek ?? '0');
      },
      set(value) {
        this.dataset.seek = String(value);
      }
    });
    HTMLMediaElement.prototype.play = async () => {};
  });
  await web.goto(site + '/de/' + actual.slug, { waitUntil: 'domcontentloaded' });
  await e(web.locator('.ps-video-chapters button')).toHaveCount(15);
  for (const x of actual.sections.filter((s: Fields) => s.type === 'videoChapters')) {
    const node = web.locator('#' + x.id);
    assert.match(x.video.src, /^https:/);
    assert.equal((await fetch(x.video.poster)).status, 200);
    for (const [i, c] of x.chapters.entries()) {
      assert.ok(i ? c.start > x.chapters[i - 1].start : c.start === 0);
      await node.locator('.ps-video-chapters button').nth(i).click();
      await e(node.locator('video')).toHaveAttribute('data-seek', String(c.start));
    }
  }
  console.log('15 jumps, local posters, invalid chapter and time input');
  const grid = hobby.draft.sections.find((x: Fields) => x.type === 'grid'),
    [a, b] = grid.blocks;
  const box = await open(hobby, grid);
  await box
    .getByText(/Spaltenbreite/)
    .first()
    .click();
  const size = box.getByLabel('M', { exact: true }).first();
  await size.fill('6');
  await size.press('Tab');
  await box.locator('#child-' + a.sections[0].id).click();
  await box.getByLabel('Anfangskarte').selectOption('#0');
  await button('Karte nach unten').click();
  await e(box.getByLabel('Anfangskarte')).toHaveValue('#1');
  await box.locator('#child-' + b.sections[0].id).click();
  await box.locator('.ProseMirror a:visible').first().click();
  await page.keyboard.press('Control+k');
  await e(page.getByLabel('Linktext', { exact: true })).toHaveValue(/.+/);
  await page.getByLabel('Linktext', { exact: true }).fill('Modellbau ansehen');
  await button('Link übernehmen').click();
  await box.getByLabel('In Block verschieben').selectOption(a.id);
  await save();
  const next = await read('hobbies'),
    newGrid = next.draft.sections.find((x: Fields) => x.type === 'grid');
  const [first, second] = newGrid.blocks;
  assert.deepEqual(first.span, { ...a.span, m: 6 });
  assert.deepEqual(second.span, b.span);
  assert.equal(first.sections[0].initialItemKey, a.sections[0].list[0].id);
  assert.deepEqual(localize(first.sections[1], 'en'), localize(b.sections[0], 'en'));
  assert.equal(localize(first.sections[1], 'de').blocks[0].text[0].text, 'Modellbau ansehen');
  assert.equal(second.sections.length, 0);
  await open(hobby, grid);
  await box.locator('#child-' + b.sections[0].id).click();
  await box.getByLabel('In Block verschieben').selectOption(b.id);
  await save();
  await publish(await read('hobbies'));
  for (const l of ['de', 'en'])
    assert.equal((await content(hobby.id, l)).sections[4].blocks[0].span.m, 6);
  console.log('grid, carousel, link and languages');
  const rows = samples(example.draft.sections[0].image.src.split('/').pop());
  const test = await edit('sections', (d) => (d.sections = rows));
  await page.goto('/seiten?id=' + example.id);
  page.on('dialog', (d) => d.accept());
  for (const s of rows) {
    console.log('editor', s.type);
    const n = page.locator('#section-' + s.id);
    await n.locator('button[aria-expanded]').first().click();
    const title = n.getByLabel('Titel der Section', { exact: true });
    await e(n.getByLabel('Überschrift', { exact: true }).first()).toBeVisible();
    if (!(await title.isVisible()))
      await n.getByRole('button', { name: 'Titel getrennt bearbeiten' }).first().click();
    await e(title).toBeVisible();
    await title.fill('Test ' + s.type);
    await n.getByRole('button', { name: 'Duplizieren', exact: true }).first().click();
    await e(page.locator('article[id^="section-"]')).toHaveCount(17);
    await page
      .locator('article')
      .getByRole('button', { name: 'Entfernen', exact: true })
      .first()
      .click();
    await e(page.locator('article[id^="section-"]')).toHaveCount(16);
  }
  await save();
  await page.reload();
  const saved = await read('sections');
  assert.equal(saved.version, test.version + 1);
  for (const [i, s] of rows.entries()) {
    s.title = { ...(s.title as { de: string; en: string }), de: 'Test ' + s.type };
    assert.deepEqual(strip(saved.draft.sections[i]), strip(s));
  }
  await button('Vorschau').click();
  await e(page.frameLocator('iframe').locator('#' + rows[0].id)).toBeAttached();
  await button('Schließen').click();
  await publish(saved);
  for (const l of ['de', 'en']) {
    const out = await content(saved.id, l);
    for (const k of ['searchable', 'indexable', 'sitemap']) assert.equal(out[k], example.draft[k]);
    await web.goto(site + '/' + l + '/' + out.slug, { waitUntil: 'domcontentloaded' });
    for (const s of rows) await e(web.locator('#' + s.id)).toBeAttached();
  }
  console.log(
    '16 edited, duplicated, removed, saved, reopened, previewed, published and rendered DE/EN'
  );
  await back();
  assert.equal((await content(saved.id, 'de')).sections.length, example.draft.sections.length);
} catch (error) {
  await shot('Probe-Fehler');
  console.log((await page.locator('[role=alert]').allTextContents()).join(' ').slice(0, 250));
  throw error;
} finally {
  await close();
  await browser.close();
  await db.end();
}
