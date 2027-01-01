import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, rollback } from '../src/lib/server/publication.ts';
import { owner } from './browser-owner.ts';
import { openapi } from '../src/lib/api-spec.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const origin = process.env.ORIGIN!;
const fixture = process.env.TEST_SHOWCASE
  ? JSON.parse(readFileSync(process.env.TEST_SHOWCASE, 'utf8'))
  : {
      title: 'Example',
      de: 'Beispiel',
      sku: 'P-1',
      detail: 'Assembly',
      description: 'Montage',
      steps: 0,
      adjustable: false
    };
const initial = await transaction(state);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 180000
});
const { page, close } = await owner(browser);
const e = expect.configure({ timeout: 135000 });
page.setDefaultTimeout(135000);
const errors: string[] = [];
page.on('pageerror', (err) => errors.push(err.message));
page.on('request', (req) => {
  if (req.headers().authorization) errors.push('unexpected browser authorization');
});
const b = (name: string) => page.getByRole('button', { name, exact: true });
const shot = async (name: string) => {
  const dir = process.env.TEST_SHOTS;
  if (dir) {
    assert(isAbsolute(dir));
    await page.screenshot({ path: join(dir, name + '.png') });
  }
};
const read = async (path: string, status = 200, method = 'GET', auth = true) => {
  const r = await fetch(origin + '/api/v1/' + path, {
    method,
    headers: auth ? { Authorization: 'Bearer ' + process.env.DELIVERY_KEY } : {}
  });
  assert.equal(r.status, status);
  if (method === 'HEAD') return;
  const value = await r.json();
  assert(!JSON.stringify(value).includes(process.env.DELIVERY_KEY!));
  return value;
};
try {
  const before = await read('collections?locale=de');
  await read('collections?locale=de', 401, 'GET', false);
  await read('collections?locale=de', 405, 'POST');
  await read('collections?locale=de', 200, 'HEAD');
  await read('collections?locale=en&locale=de', 400);
  await read('openapi.json', 401, 'GET', false);
  const spec = await read('openapi.json');
  assert.deepEqual(spec, openapi);
  assert.equal(Object.keys(spec.paths).length, 7);
  const req = await fetch(origin + '/developer/query', {
    method: 'POST',
    headers: { origin, 'Content-type': 'application/json' },
    body: '{}'
  });
  assert.equal(req.status, 401);
  const bad = await page.request.post('/developer/query', {
    headers: { origin },
    data: { operation: 'post', values: { locale: 'de', slug: '../library' } }
  });
  assert.equal(bad.status(), 400);
  console.log('Token, methods, schema, session and path validation');
  await page.goto('/sammlungen/typen', { waitUntil: 'domcontentloaded' });
  await e(page.getByLabel('Startwert für neue Modelle')).toBeVisible();
  await b('+ Neuer Typ').click();
  await page.getByLabel('Name des Sammlungstyps').fill('Produkte · ' + randomUUID().slice(-5));
  for (const [name, kind] of [
    ['Artikelnummer', 'text'],
    ['Beschreibung', 'translated'],
    ['Montageschritte', 'number'],
    ['Kategorie', 'choice'],
    ['Höhenverstellbar', 'toggle']
  ]) {
    await b('Feld hinzufügen').click();
    await page.getByLabel('Feldname').last().fill(name);
    await page.getByLabel('Feldtyp').last().selectOption(kind);
    if (kind === 'choice') await page.getByLabel(/Auswahlmöglichkeiten/).fill('Industrie\nElektronik');
  }
  await b('Felder speichern').click();
  await e(page.getByRole('status')).toContainText('Felder gespeichert');
  await b('Einträge').click();
  await page.getByLabel('Titel · DE').fill(fixture.de);
  await page.getByLabel('Beschreibung · DE').fill(fixture.description);
  await page.getByLabel('Artikelnummer').fill(fixture.sku);
  await page.getByLabel('Montageschritte').fill(String(fixture.steps));
  await page.getByLabel('Kategorie').selectOption({ label: 'Industrie' });
  await page.getByLabel('Höhenverstellbar').selectOption(String(fixture.adjustable));
  await b('EN').click();
  await page.getByLabel('Titel · EN').fill(fixture.title);
  await page.getByLabel('Beschreibung · EN').fill(fixture.detail);
  await b('Entwurf speichern').click();
  await e(page.getByRole('status')).toContainText('Entwurf gespeichert');
  const params = new URL(page.url()).searchParams;
  const type = params.get('type')!,
    entry = params.get('record')!;
  const route = 'collections/' + type + '/' + entry;
  await read(route + '?locale=de', 404);
  page.once('dialog', (d) => d.accept());
  await b('Veröffentlichen').click();
  await e(page.getByRole('status')).toContainText('API veröffentlicht');
  await shot('Freigabe');
  const edit = page.url();
  const saved = await read(route + '?locale=en');
  assert.equal(saved.entry.title, fixture.title);
  assert.deepEqual(
    saved.entry.fields.map((f: { value: unknown }) => f.value),
    [fixture.sku, fixture.detail, fixture.steps, 'Industrie', fixture.adjustable]
  );
  const de = await read(route + '?locale=de');
  assert.equal(de.entry.title, fixture.de);
  assert.deepEqual((await read('collections/' + type + '?locale=de')).entries, [de.entry]);
  assert.equal((await read('collections?locale=de')).collections.length, before.collections.length + 1);
  console.log('Published product via browser, all field types, single and list API');
  await page.getByRole('link', { name: /In der API öffnen/ }).click();
  await e(page.locator('pre')).toContainText(fixture.title);
  assert.deepEqual(JSON.parse(await page.locator('pre').innerText()), saved);
  assert(!(await page.content()).includes(process.env.DELIVERY_KEY!));
  await e(
    page.getByRole('combobox', { name: 'Eintrag', exact: true }).locator('option:checked')
  ).toContainText(fixture.title);
  await shot('Developer');
  await b('JSON-Baum').click();
  await e(page).toHaveURL(/format=tree/);
  const branch = page.locator('.tree summary').filter({ hasText: 'entry' });
  await branch.click();
  const fields = page.locator('.tree summary').filter({ hasText: 'fields' });
  await fields.click();
  await page.locator('.tree summary').filter({ hasText: '[0]' }).click();
  await e(page.locator('.tree')).toContainText(fixture.sku);
  await shot('Baum');
  await branch.click();
  await e(fields).toBeHidden();
  await b('Raw JSON').click();
  assert.deepEqual(JSON.parse(await page.locator('pre').innerText()), saved);
  await page.getByLabel('Sprache').selectOption('de');
  await b('Abfragen').click();
  await e(page.locator('pre')).toContainText(fixture.de);
  assert.deepEqual(JSON.parse(await page.locator('pre').innerText()), de);
  assert.deepEqual(await (await page.request.get('/developer/openapi.json')).json(), spec);
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await shot('Developer-mobil');
  await page.setViewportSize({ width: 1440, height: 920 });
  for (const name of [
    'Sammlungstypen',
    'Einträge',
    'Blogbeiträge',
    'Einzelner Beitrag',
    'Seiten und Modelle',
    'Adresse auflösen'
  ]) {
    await page.locator('aside button').filter({ hasText: name }).click();
    await b('Abfragen').click();
    await e(page.locator('.bar span')).toContainText('200');
  }
  console.log('All seven developer operations, DE/EN, mobile, OpenAPI parity');
  await page.goto(edit, { waitUntil: 'domcontentloaded' });
  page.once('dialog', (d) => d.accept());
  await b('Veröffentlichung zurücknehmen').click();
  await e(page.getByRole('status')).toContainText('zurückgenommen');
  await read(route + '?locale=de', 404);
  assert.deepEqual(errors, []);
  console.log('Entry withdrawn, no browser errors');
} catch (err) {
  await shot('Developer-error');
  console.log((await page.locator('body').innerText()).slice(0, 440));
  throw err;
} finally {
  await close();
  await browser.close();
  await transaction(async (c) => {
    const current = await state(c);
    if (current.release_id !== initial.release_id)
      await rollback(c, initial.release_id, current.generation);
  });
  await db.end();
}
