import { chromium, expect } from '@playwright/test';
import { db, transaction } from '../src/lib/server/db.ts';
import { state } from '../src/lib/server/publication.ts';
import { owner } from './browser-owner.ts';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const initial = await transaction(state);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 120000
});
const a = await owner(browser),
  b = await owner(browser),
  p = a.page;
const errors: string[] = [];
for (const session of [a, b]) {
  session.page.setDefaultTimeout(40000);
  session.page.on('pageerror', (e) => errors.push(e.message));
}
const e = expect.configure({ timeout: 30000 }),
  shots = process.env.TEST_SHOTS;
async function shot(name: string) {
  if (!shots) return;
  assert.ok(isAbsolute(shots));
  await mkdir(shots, { recursive: true });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: join(shots, name + '.png') });
}
const button = (name: string) => p.getByRole('button', { name, exact: true });
try {
  const roots = await db.query(
    "SELECT id FROM content_items WHERE draft->>'domain'='model' ORDER BY (draft->>'rank')::integer"
  );
  assert.equal(roots.rowCount, 6);
  const url = '/sammlungen?id=' + roots.rows[0].id;
  const requests: string[] = [];
  p.on('request', (r) => requests.push(new URL(r.url()).pathname));
  await p.goto('/sammlungen');
  await e(p.locator('.gallery button')).toHaveCount(6);
  await p.waitForFunction(() =>
    Array.from(document.querySelectorAll('.gallery img')).every(
      (i) => (i as HTMLImageElement).naturalWidth
    )
  );
  assert.ok(!requests.some((r) => r.startsWith('/private/') || r.startsWith('/media/')));
  await shot('01-Katalog');
  await p.locator('.gallery button').first().focus();
  await p.keyboard.press('Enter');
  await e(p.getByLabel('Modellname')).toBeVisible();
  await shot('02-Modell');
  await button('Detail-Sections').click();
  await p.locator('[data-block="parts-list"] .summary').click();
  await e(p.locator('tbody tr')).toHaveCount(45);
  await p.getByLabel('Teile suchen').fill('3020');
  await e(p.locator('tbody')).toContainText('3020');
  await shot('03-Inventar');
  await button('Allgemeine Informationen').click();
  await b.page.goto(url);
  const field = p.getByLabel('Modellname'),
    other = b.page.getByLabel('Modellname');
  await e(other).toBeVisible();
  await field.fill('Probe links');
  await other.fill('Probe rechts');
  const gate = Promise.withResolvers<void>();
  await p.route('**/collections', async (r) => {
    if (r.request().method() === 'POST') await gate.promise;
    await r.continue();
  });
  const sent = p.waitForRequest((r) => r.method() === 'POST');
  await button('Speichern').click();
  await sent;
  try {
    await e(p.locator('.catalog')).toHaveAttribute('inert', '');
  } finally {
    gate.resolve();
  }
  await e(p.getByRole('status')).toContainText('Entwurf gespeichert');
  await b.page.getByText('Speichern', { exact: true }).click();
  await e(b.page.getByRole('alert')).toContainText('Versionskonflikt');
  await e(other).toHaveValue('Probe rechts');
  await p.reload();
  await e(field).toHaveValue('Probe links');
  await p.emulateMedia({ colorScheme: 'dark' });
  await p.setViewportSize({ width: 390, height: 844 });
  await button('EN').click();
  await e(field).not.toHaveValue('Probe links');
  await e(p.locator('.catalog')).toBeVisible();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await shot('04-Mobil');
  assert.deepEqual(errors, []);
  assert.deepEqual(await transaction(state), initial);
  console.log(
    'Catalogue, thumbnails only, keyboard, bounded inventory, delayed save, stale session, narrow screen, language and dark appearance'
  );
} finally {
  await a.close();
  await b.close();
  await browser.close();
  await db.end();
}
