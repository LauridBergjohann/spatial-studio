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
page.setDefaultTimeout(45000);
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

try {
  const source = await read('publications'),
    career = await read('career');
  const entry = source.draft.sections.find(
    (x: Fields) => x.type === 'mediaText' && x.media?.document && x.id.includes('master')
  );
  assert.ok(entry);
  const find = (d: Fields) => d.sections.find((x: Fields) => x.id === entry.id);
  const related = (d: Fields) =>
    d.sections
      .find((s: Fields) => s.type === 'timeline')
      .categories.flatMap((x: Fields) => x.events)
      .filter((x: Fields) => x.action?.href?.endsWith('#' + entry.id));
  const before = await content(source.id, 'de'),
    journey = await content(career.id, 'de'),
    doc = find(before);
  const work = page.locator('#section-' + entry.id);
  await page.goto('/seiten?id=' + source.id + '&section=' + entry.id);
  const heading = work.getByLabel('Überschrift', { exact: true }),
    level = work.getByLabel('Ebene', { exact: true }),
    size = work.getByLabel('Größe der Überschrift'),
    align = work.getByLabel('Ausrichtung der Überschrift');
  await e(heading).toHaveValue(doc.headline);
  await e(level).toHaveValue('2');
  await e(size).toHaveValue('m');
  await e(align).toHaveValue('');
  await e(work.getByLabel('Titel der Section')).toHaveCount(0);
  await e(button('Speichern')).toBeDisabled();
  const web = await page.context().newPage();
  const see = async (n: number, alignment: string, size: string) => {
    // A second navigation to the very same hash is a same-document jump in Chromium.
    await web.goto('about:blank');
    await web.goto(site + '/de/' + before.slug + '#' + entry.id, { waitUntil: 'domcontentloaded' });
    const title = web.locator('#' + entry.id + ' h' + n + '.headline');
    await e(title).toHaveText(doc.headline);
    const panel = title.locator('..');
    await e(panel).toHaveAttribute('data-size', size);
    await e(panel).toHaveAttribute('data-align', alignment);
    return title.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  };
  const old = await see(2, 'left', 'm');
  await heading.fill('Test');
  await e(heading).toBeFocused();
  await work.getByText('Titel getrennt bearbeiten').click();
  await e(work.getByLabel('Titel der Section')).toHaveValue('Test');
  await heading.fill(doc.headline);
  page.once('dialog', (d) => d.accept());
  await work.getByText('Überschrift als Titel verwenden').click();
  const medium = work.getByLabel('Medienart · DE und EN');
  await medium.selectOption('image');
  await e(work.getByText(/Aufbewahrt/)).toBeVisible();
  await medium.selectOption('document');
  await level.selectOption('3');
  await size.selectOption('xl');
  await align.selectOption('right');
  await button('Speichern').click();
  await e(page.locator('.desk [role=status]').first()).toHaveText('Entwurf gespeichert');
  const modified = await read('publications');
  assert.deepEqual(strip(find(modified.draft).media), strip(entry.media));
  assert.deepEqual(strip(find(modified.draft).headline), strip(entry.headline));
  await publish(modified);
  const updated = find(await content(source.id, 'de'));
  assert.deepEqual(updated.media, doc.media);
  const linked = related(await content(career.id, 'de'));
  assert.equal(linked.length, related(journey).length);
  assert.ok(linked.length);
  assert.deepEqual(linked[0].media.document.pages, doc.media.document.pages);
  assert.ok((await see(3, 'right', 'xl')) > old);
  await web.setViewportSize({ width: 390, height: 844 });
  await see(3, 'right', 'xl');
  await back();
  await see(2, 'left', 'm');
  console.log(
    'Heading semantics, computed font size, responsive alignment, restored document and timeline',
    doc.media.document.pages.length
  );
} catch (error) {
  await shot('Fehler-Ebene');
  throw error;
} finally {
  await close();
  await browser.close();
  await db.end();
}
