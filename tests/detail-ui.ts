import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { join, isAbsolute } from 'node:path';
import { owner } from './browser-owner.ts';
import { db, transaction } from '../src/lib/server/db.ts';
import { change } from '../src/lib/server/records.ts';
import { activate, prepare, reindex, state, rollback } from '../src/lib/server/publication.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const initial = await transaction(state);
const item = (
  await db.query(
    "SELECT d.* FROM content_items d JOIN release_members m ON m.document_id=d.id WHERE m.release_id=$1 AND draft->>'domain'='model' ORDER BY source_key LIMIT 1",
    [initial.release_id]
  )
).rows[0];
assert.ok(item);
const browser = await chromium.launch({
  args: [
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader'
  ],
  timeout: 180000
});
const { page, close } = await owner(browser);
const e = expect.configure({ timeout: 135000 });
page.setDefaultTimeout(135000);
const errors: string[] = [];
page.on('pageerror', (err) => {
  errors.push(err.message);
  console.log(err.message.slice(0, 128));
});
const shot = async (name: string) => {
  const dir = process.env.TEST_SHOTS;
  if (dir) {
    assert(isAbsolute(dir));
    await page.screenshot({ path: join(dir, name + '.png') });
  }
};
const b = (name: string) => page.getByRole('button', { name, exact: true });
const add = async () => {
  await b('Section hinzufügen').click();
  await page
    .getByRole('dialog', { name: 'Section wählen' })
    .getByRole('button', { name: 'Überschrift', exact: true })
    .click();
  await e(page.locator('.block.expanded .summary')).toContainText('Überschrift');
};
try {
  await page.goto('/sammlungen?id=' + item.id, { waitUntil: 'domcontentloaded' });
  await e(page.getByLabel('Modellname')).toHaveValue(item.draft.title.de);
  await shot('Basis');
  await page.getByLabel('Untertitel', { exact: true }).fill('Studio Demo');
  await page.getByLabel('Eyebrow', { exact: true }).fill('Katalog');
  await b('Detail-Sections').click();
  const story = page.locator('[data-block=description]');
  await story.locator('.summary').click();
  await e(page.getByLabel('Überschrift', { exact: true })).toHaveValue(item.draft.story.headline.de);
  await e(page).toHaveURL(/section=description/);
  const parts = page.locator('[data-block=parts-list]');
  page.once('dialog', (d) => d.accept());
  await parts.getByLabel('Section entfernen').click();
  await e(parts).toHaveCount(0);
  await b('+ Teile').click();
  await e(parts).toBeVisible();
  await add();
  const selected = page.locator('.block.expanded');
  await selected.getByLabel('Section duplizieren').click();
  page.once('dialog', (d) => d.accept());
  await selected.getByLabel('Section entfernen').click();
  const heading = page
    .locator('.block')
    .filter({ has: page.locator('.summary').filter({ hasText: 'Überschrift' }) });
  await heading.locator('.summary').click();
  await heading.getByLabel('Nach oben', { exact: true }).first().click();
  await e(page.locator('.block .summary').last()).toContainText('Teile');
  await b('EN').click();
  await b('Speichern').click();
  await e(page.getByRole('status')).toContainText('Entwurf gespeichert');
  const url = new URL(page.url());
  assert.equal(url.searchParams.get('lang'), 'en');
  assert.equal(url.searchParams.get('tab'), 'details');
  const anchor = url.searchParams.get('section')!;
  assert.match(anchor, /^section-/);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await e(selected).toHaveAttribute('data-block', anchor);
  await e(b('EN')).toHaveAttribute('aria-pressed', 'true');
  await shot('Sections');
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  console.log('Metadata, restored model blocks, section copy, remove, reorder and URL reload');
  const saved = (await db.query('SELECT version,draft FROM content_items WHERE id=$1', [item.id]))
    .rows[0];
  assert.deepEqual(saved.draft.story, item.draft.story);
  assert.equal(saved.draft.sections[0].id, anchor);
  await transaction(async (c) =>
    activate(c, await prepare(c, [{ id: item.id, version: saved.version }]))
  );
  for (const lang of ['de', 'en']) {
    const res = await fetch(site + '/api/models/' + item.source_key + '?lang=' + lang);
    assert.equal(res.status, 200);
    const detail = await res.json();
    if (lang === 'de') assert.equal(detail.element.eyebrow, 'Katalog');
    assert.equal(detail.detailOrder.at(-2), anchor);
    assert.equal(detail.content.sections[0].type, 'heading');
    const r = await fetch(site + detail.href);
    assert.equal(r.status, 200);
    const html = await r.text();
    assert(html.includes('id="' + anchor + '"'), 'Missing detail heading');
    assert(html.indexOf('id="' + anchor + '"') < html.indexOf('id="parts-list"'), 'Section order');
  }
  console.log('Model detail published in both languages and rendered by the test website');
  assert.deepEqual(errors, []);
} finally {
  await close();
  await browser.close();
  await transaction(async (c) => {
    const current = await state(c);
    if (current.release_id !== initial.release_id)
      await rollback(c, initial.release_id, current.generation);
    const x = (await c.query('SELECT * FROM content_items WHERE id=$1', [item.id])).rows[0];
    if (x.version !== item.version) await reindex(c, await change(c, x, item.draft));
  });
  await db.end();
}
