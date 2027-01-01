import { chromium, expect } from '@playwright/test';
import { owner } from './browser-owner.ts';
import { db, transaction } from '../src/lib/server/db.ts';
import { state } from '../src/lib/server/publication.ts';
import type { Fields } from '../src/lib/content.ts';
import assert from 'node:assert/strict';
import { join, isAbsolute } from 'node:path';
import { mkdir } from 'node:fs/promises';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const initial = await transaction(state);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 120000
});
const { page: p, close } = await owner(browser);
p.setDefaultTimeout(125000);
const errors: string[] = [];
p.on('pageerror', (e) => errors.push(e.message));
const e = expect.configure({ timeout: 100000 }),
  shots = process.env.TEST_SHOTS;
async function shot(name: string) {
  if (!shots) return;
  assert.ok(isAbsolute(shots));
  await mkdir(shots, { recursive: true });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: join(shots, name + '.png') });
}
const button = (name: string) => p.getByRole('button', { name, exact: true });
const block = (id: string) => p.locator('[data-block="' + id + '"] .summary').click();
const click = (s: string) => button(s).click();
const fill = (s: string, v: string) => p.getByLabel(s, { exact: true }).fill(v);
const choice = async (s: string, key?: string) => {
  await click(s + ' auswählen');
  const dialog = p.getByRole('dialog', { name: s, exact: true });
  if (key) await dialog.getByRole('searchbox').fill(key);
  await dialog.locator('.results button').first().click();
};
async function image(label: string, asset: { id: string; name: string }) {
  const slot = p.locator('.asset-slot').filter({ has: p.getByText(label, { exact: true }) });
  await slot.getByText('Aus Medien wählen').click();
  const d = p.getByRole('dialog', { name: 'Medienwähler' });
  await d.getByLabel('Medien durchsuchen').fill(asset.name);
  await d.locator('.card[data-file="' + asset.id + '"]').click();
  await d.getByRole('button', { name: /V\d+ übernehmen/ }).click();
  await e(slot.locator('img')).toBeVisible();
}
async function request(path: string, status = 200, lang = 'de') {
  const r = await fetch(site + path, { redirect: 'manual', headers: { 'accept-language': lang } });
  assert.equal(r.status, status, path);
  return r;
}
const grid = async (l = 'de') => (await request('/api/models?lang=' + l)).json();
const save = async () => {
  await click('Speichern');
  await e(p.getByRole('status')).toContainText('Entwurf gespeichert');
  await e(button('Speichern')).toBeDisabled();
};
const activate = async () => {
  await click('Jetzt aktivieren');
  await e(p.locator('dialog[open]')).toHaveCount(0, { timeout: 90000 });
  await e(p.locator('.catalog')).not.toHaveAttribute('inert', '');
};
const review = async () => {
  await click('Freigabe prüfen');
  await click('Prüfen');
  await e(button('Jetzt aktivieren')).toBeVisible({ timeout: 90000 });
};
const back = async (generation: string) => {
  await click('Freigabe prüfen');
  await p.getByText('Früheren Stand wiederherstellen').click();
  await p.getByLabel('Früherer Stand').selectOption(generation);
  p.once('dialog', (d) => d.accept());
  await click('Wiederherstellen');
  await e(p.locator('dialog[open]')).toHaveCount(0, { timeout: 90000 });
  await e(p.locator('.catalog')).not.toHaveAttribute('inert', '');
};
try {
  const original = await grid();
  assert.equal(original.list.length, 6);
  const reference = original.models[0];
  const title = { de: 'Komet Sieben', en: 'Comet Seven' };
  const api = (id: string, l: string) => '/api/models/' + id + '?lang=' + l;
  const get = async (id: string, l = 'de') => (await request(api(id, l))).json();
  const staff = (
    await db.query(
      "SELECT source_key,draft->>'domain' family,id FROM content_items WHERE draft ? 'domain'"
    )
  ).rows;
  const kit = (
    await db.query("select draft->>'kitId' id from content_items where source_key=$1", [reference.id])
  ).rows[0].id;
  const asset = (
    await db.query(
      "SELECT a.id,a.name FROM content_items i JOIN assets a ON '/private/'||a.id=i.draft->>'poster' WHERE i.source_key=$1",
      [reference.id]
    )
  ).rows[0];
  assert.ok(asset);
  const source = staff.find((x) => x.id === kit);
  await p.goto('/sammlungen');
  await e(p.locator('.gallery button')).toHaveCount(6);
  await click('Neu');
  await e(p.getByLabel('Modellname')).toBeVisible();
  const id = new URL(p.url()).searchParams.get('id');
  assert.ok(id);
  const key = (await db.query('select source_key from content_items where id=$1', [id])).rows[0]
    .source_key;
  console.log('New identity, six active cards');
  await fill('Modellname', title.de);
  await fill('Beschreibung', 'Ein Fahrzeug für eine Expedition.');
  await image('Kartenbild und Poster', asset);
  await click('EN');
  await fill('Modellname', title.en);
  await fill('Beschreibung', 'A vehicle for an expedition.');
  await click('Detail-Sections');
  await block('description');
  await fill('Überschrift', 'Ready for liftoff');
  await click('+ Absatz');
  await fill('Text', 'We are ready.');
  await block('included');
  await image('Übersichtsbild', asset);
  await fill('Alternativtext', 'Expedition');
  await click('+ Element');
  await fill('Titel', 'Wheels');
  await click('DE');
  await block('description');
  await fill('Überschrift', 'Startklar');
  await fill('Text', 'Die Reise beginnt.');
  await block('included');
  await fill('Alternativtext', 'Expedition');
  await fill('Titel', 'Räder');
  await click('Allgemeine Informationen');
  await choice('Entwurf von');
  await choice('Serie');
  await choice('Geprüfter Bausatz', source.source_key);
  await click('Detail-Sections');
  await block('parts-list');
  for (const format of ['CSV', 'XML']) await p.getByLabel(format + ' freigeben').check();
  await block('related');
  await click('+ Empfehlung');
  await choice('Modell', reference.id);
  await click('+ Sammlung');
  await choice('Sammlung');
  await click('Section hinzufügen');
  await p
    .getByRole('dialog', { name: 'Section wählen' })
    .getByRole('button', { name: 'Überschrift', exact: true })
    .click();
  await e(p.locator('.block.expanded')).toContainText('Überschrift');
  await p
    .locator('.block.expanded')
    .getByRole('button', { name: 'Nach oben', exact: true })
    .first()
    .click();
  await shot('Detail-Sections');
  await save();
  await request(api(key, 'de'), 404);
  await request(api(key, 'en') + '&exists', 404);
  assert.equal((await grid()).list.length, 6);
  console.log('Saved via form, not public');
  async function preview() {
    const r = p.waitForResponse((r) => r.url().includes('/proof/'), { timeout: 90000 });
    await click('Vorschau');
    const response = await Promise.race([
      r,
      p
        .locator('dialog[open] [role=alert]')
        .waitFor({ timeout: 90000 })
        .then(() => {
          throw Error('Vorschau abgewiesen');
        })
    ]);
    assert.equal(response.status(), 200);
    const url = response.url();
    assert.notEqual((await fetch(url, { redirect: 'manual' })).status, 200);
    await e(p.frameLocator('iframe').locator('body')).toContainText(title.de);
    return url;
  }
  const priv = await preview();
  await e(p.frameLocator('iframe').getByText(/PDF herunterladen/)).toHaveCount(0);
  await click('Schließen');
  await block('assembly-instructions');
  await p.getByLabel('PDF freigeben').check();
  await save();
  assert.notEqual((await p.request.get(priv)).status(), 200);
  await preview();
  await shot('07-Vorschau');
  await p.getByLabel('Vorschausprache').selectOption('en');
  await e(p.frameLocator('iframe').locator('body')).toContainText(title.en);
  await click('Vergleich zeigen');
  await shot('08-Freigabe');
  await activate();
  const seven = await transaction(state);
  assert.notEqual(seven.release_id, initial.release_id);
  console.log('Activated through private bilingual preview');
  let share = '';
  for (const l of ['de', 'en'] as const) {
    const g = await grid(l);
    const matches = g.models.filter((m: Fields) => m.id === key);
    assert.equal(g.list.length, 7);
    assert.equal(matches.length, 1);
    const placements = g.content?.spatial
      ? g.scene.placements.filter((p: Fields) => p.model)
      : g.scene.placements;
    assert.equal(placements.length, 7);
    for (const read of [
      (x: Fields) => x.id,
      (x: Fields) => x.position,
      (x: Fields) => x.portrait.position
    ])
      assert.equal(new Set(placements.map((x: Fields) => JSON.stringify(read(x)))).size, 7);
    const d = await get(key, l);
    share = d.content.sharePath;
    assert.equal(d.name, title[l]);
    assert.equal(d.content.sections[0].type, 'heading');
    assert.equal(d.detailOrder.at(-2), d.content.sections[0].id);
    assert.ok((await (await request(d.href)).text()).includes(d.content.sections[0].id));
    assert.equal(d.href, matches[0].href);
    assert.equal(d.related[0].id, reference.id);
    assert.equal(d.collections.length, 1);
    assert.equal(d.guide.pages.length, 7);
    assert.ok(d.authors.length);
    for (const v of Object.values(d.downloads) as string[])
      assert.ok((await fetch(v, { method: 'HEAD' })).ok);
    assert.equal(Object.keys(d.downloads).length, 3);
    assert.ok((await (await request(d.href)).text()).includes(title[l]));
    const redirect = await request(share, 307, l);
    assert.equal(redirect.headers.get('location'), d.href);
    const hits = await (
      await request('/api/search?lang=' + l + '&q=' + encodeURIComponent(title[l]))
    ).json();
    assert.equal(hits.models.filter((x: Fields) => x.id === key).length, 1);
    assert.equal((await (await request('/sitemap.xml')).text()).split(d.href + '</loc>').length, 2);
  }
  const first = await get(key);
  await click('Allgemeine Informationen');
  await fill('Modellname', 'Komet Acht');
  await e(p.getByLabel('Slug · DE')).toHaveValue(first.slugs.de.split('/').pop()!);
  await choice('Übergeordnete Seite', 'model-making');
  await save();
  await review();
  await activate();
  const moved = await get(key);
  assert.equal(moved.name, 'Komet Acht');
  assert.notEqual(moved.href, first.href);
  assert.equal(moved.href.split('/').at(-1), first.href.split('/').at(-1));
  assert.equal((await request(first.href, 307)).headers.get('location'), moved.href);
  await request(moved.href);
  await fill('Slug · DE', 'neuer-komet');
  await click('EN');
  await fill('Slug · EN', 'another-comet');
  await save();
  await review();
  await activate();
  for (const l of ['de', 'en']) {
    const d = await get(key, l);
    assert.equal(d.content.sharePath, share);
    assert.equal(d.breadcrumb.at(-2).href, d.href.slice(0, d.href.lastIndexOf('/')));
    assert.equal((await request(share, 307, l)).headers.get('location'), d.href);
    assert.equal(
      (await request('/' + l + '/' + first.slugs[l] + '?a=1&a=2', 307)).headers.get('location'),
      d.href + '?a=1&a=2'
    );
    const g = await grid(l);
    assert.equal(g.list.find((x: Fields) => x.id === key).href, d.href);
    await request(d.href);
  }
  console.log(
    'Both locales, canonical links, title, parent, explicit slugs, history, short link and search'
  );
  await back(initial.generation);
  assert.deepEqual((await grid()).list, original.list);
  await request(api(key, 'en'), 404);
  p.once('dialog', (d) => d.accept());
  await click('Archivieren');
  await e(button('Wiederherstellen')).toBeVisible();
  assert.equal((await grid()).list.length, 6);
  await click('Wiederherstellen');
  await e(button('Archivieren')).toBeVisible();
  await back(seven.generation);
  assert.deepEqual(await get(key), first);
  assert.equal(
    (await db.query('SELECT draft FROM content_items WHERE id=$1', [id])).rows[0].draft.title.de,
    'Komet Acht'
  );
  assert.deepEqual(errors, []);
  console.log('Six cards, seven again, newer draft kept');
} catch (err) {
  console.error(
    'Studio',
    (await p.locator('[role=alert]:visible').allTextContents()).join(' ').slice(0, 350),
    errors.slice(0, 2)
  );
  await shot('Testfehler');
  throw err;
} finally {
  await close();
  await browser.close();
  await db.end();
}
