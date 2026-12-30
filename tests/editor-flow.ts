import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { owner } from './browser-owner.ts';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, prepare, activate, rollback } from '../src/lib/server/publication.ts';
import type { Fields } from '../src/lib/content.ts';
import sharp from 'sharp';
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
page.setDefaultTimeout(50000);
page.on('pageerror', (err) => console.log('client', err.message));
const button = (name: string) => page.getByRole('button', { name, exact: true });
const read = async (key: string) =>
  (await db.query('select id,version,draft from content_items where source_key=$1', [key])).rows[0];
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
try {
  const pilot = await read('ships');
  const posts = (
    await db.query(
      'SELECT source_key FROM content_items WHERE kind=\'post\' AND draft @> \'{"sections":[{"type":"comparison"}]}\''
    )
  ).rows;
  const key = posts[0].source_key;
  const blog = await read(key);
  const old = await content(pilot.id, 'de');
  const paragraph = pilot.draft.sections[0].blocks[0].text;
  const value = 'Lokale Segelprobe ' + pilot.version;
  await page.goto('/seiten?id=' + pilot.id);
  const field = page.getByLabel('Absatz 1', { exact: true });
  await e(field).toHaveValue(paragraph.de);
  await field.fill(value);
  await button('EN').click();
  await e(field).toHaveValue(paragraph.en);
  await button('DE').click();
  await button('Gliederung').click();
  await button('Section hinzufügen').click();
  await shot('01-Auswahl');
  await page.getByRole('dialog').getByRole('button', { name: 'Bild', exact: true }).press('Enter');
  await e(page.locator('.tree-row')).toHaveCount(pilot.draft.sections.length + 1);
  await button('↶ Rückgängig').click();
  await e(field).toHaveValue(value);
  await e(page.locator('.tree-row')).toHaveCount(pilot.draft.sections.length);
  await button('↷ Wiederholen').click();
  await page.getByLabel('Bild für beide Sprachen', { exact: true }).check();
  const buf = await sharp({ create: { width: 480, height: 240, channels: 3, background: '#296c85' } })
    .png()
    .toBuffer();
  await page
    .getByLabel('Bild hochladen', { exact: true })
    .setInputFiles({ name: 'sea.png', mimeType: 'image/png', buffer: buf });
  await e(page.locator('.choice img').first()).toBeVisible();
  for (const lang of ['DE', 'EN']) {
    await button(lang).click();
    await page
      .locator('[data-field=alt] input')
      .last()
      .fill('Studio ' + lang);
  }
  await button('DE').click();
  await shot('02-Gliederung');
  await button('Speichern').click();
  await e(page.locator('.desk [role=status]')).toHaveText('Entwurf gespeichert');
  const next = await read('ships');
  paragraph.de = value;
  assert.deepEqual(strip(next.draft.sections[0]), strip(pilot.draft.sections[0]));
  await page.reload();
  await e(field).toHaveValue(value);
  await button('Vorschau').click();
  await e(page.frameLocator('iframe').getByText(value, { exact: true })).toBeVisible();
  await page.getByLabel('Vorschausprache').selectOption('en');
  await e(page.frameLocator('iframe').getByText(paragraph.en, { exact: true })).toBeVisible();
  await button('Schließen').click();
  console.log('DE + EN, image, undo/redo and protected preview passed');
  await page.goto('/editor/' + key);
  const label = page.getByLabel('Beschriftung', { exact: true }).first();
  const picture = blog.draft.sections.find((x: Fields) => x.type === 'comparison').comparison;
  const original = picture.a.label;
  await e(label).toHaveValue(original.de);
  await label.fill(value);
  await button('EN').click();
  await e(label).toHaveValue(original.en);
  await button('DE').click();
  await button('Duplizieren').click();
  await button('↶ Rückgängig').click();
  await e(label).toHaveValue(value);
  await button('Speichern').click();
  await e(page.getByText('Entwurf gespeichert', { exact: true })).toBeVisible();
  const saved = await read(key);
  original.de = value;
  assert.deepEqual(strip(saved.draft.sections), strip(blog.draft.sections));
  await page.reload();
  await e(label).toHaveValue(value);
  const selection = [next, saved].map(({ id, version }) => ({ id, version }));
  const release = await transaction((c) => prepare(c, selection));
  assert.deepEqual(await content(pilot.id, 'de'), old);
  await transaction((c) => activate(c, release));
  for (const l of ['de', 'en']) {
    const doc = await content(pilot.id, l);
    assert.equal(doc.sections[0].blocks[0].text, paragraph[l]);
    assert.equal(doc.sections.at(-1).image.alt, 'Studio ' + l.toUpperCase());
    const data = await content(blog.id, l);
    assert.ok(JSON.stringify(data).includes(original[l]));
  }
  console.log('joint release, actual local website DE + EN passed');
  await transaction(async (c) => rollback(c, initial.release_id, (await state(c)).generation));
  assert.deepEqual(await content(pilot.id, 'de'), old);
  console.log('rollback passed');
} catch (error) {
  await shot('B-Fehler');
  console.log((await page.locator('[role=alert]').allTextContents()).join(' ').slice(0, 250));
  throw error;
} finally {
  await close();
  await browser.close();
  await db.end();
}
