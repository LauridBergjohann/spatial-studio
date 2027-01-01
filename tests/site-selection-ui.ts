import { chromium, expect } from '@playwright/test';
import { join, isAbsolute } from 'node:path';
import assert from 'node:assert/strict';
import { db } from '../src/lib/server/db.ts';
import { owner } from './browser-owner.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 180000
});
const { page, close } = await owner(browser);
const e = expect.configure({ timeout: 90000 });
page.setDefaultTimeout(90000);
const errors: string[] = [];
page.on('pageerror', (err) => errors.push(err.message));
page.on('request', (req) => {
  if (req.headers().authorization) errors.push('browser credentials');
});
const b = (name: string) => page.getByRole('button', { name, exact: true });
const shot = async (name: string) => {
  const dir = process.env.TEST_SHOTS;
  if (dir) {
    assert(isAbsolute(dir));
    await page.screenshot({ path: join(dir, name + '.png') });
  }
};
const response = async (button: string) => {
  const api = page.waitForResponse((r) => r.url().endsWith('/developer/query'));
  await b(button).click();
  const r = await api;
  assert.equal(r.status(), 200);
  const x = await r.json();
  await e(page.locator('.bar span')).toContainText('200');
  return x;
};
try {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/sammlungen', { waitUntil: 'domcontentloaded' });
  await e(page.getByLabel('Katalog durchsuchen')).toBeVisible();
  await e(page.locator('.catalog aside')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await e(page.locator('.catalog')).toHaveCSS('color', 'rgb(24, 39, 53)');
  await page.locator('.catalog .items button').first().click();
  await e(page.locator('.catalog article')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await e(page.getByLabel('Modellname')).toBeVisible();
  await shot('Sammlungen-hell');
  await page.emulateMedia({ colorScheme: 'light' });
  await e(page.locator('.catalog article')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/developer', { waitUntil: 'domcontentloaded' });
  await e(page.locator('pre')).toContainText('collections');
  assert((await response('Veröffentlichte Modelle anzeigen →')).models.length > 0);
  await e(page).toHaveURL(/include=models/);
  const path = page.getByLabel(/Seitenpfad/);
  await path.fill('/');
  await b('Mit Website-Daten').click();
  const full = await response('Abfragen');
  assert.ok(full.content && full.globals && full.footer && full.navigation && full.shellVersion);
  const cached = await response('Mit Version abfragen');
  assert.equal(cached.shellVersion, full.shellVersion);
  assert.deepEqual(cached.content, full.content);
  assert(!('globals' in cached || 'navigation' in cached || 'footer' in cached));
  await b('Nur Inhalt').click();
  const id = full.content.sections[0].id;
  await page.getByLabel(/Section-ID/).fill(id);
  const single = await response('Abfragen');
  assert.deepEqual(single.content.sections, [full.content.sections[0]]);
  await b('JSON-Baum').click();
  await e(page).toHaveURL(/format=tree/);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await e(page.getByLabel(/Section-ID/)).toHaveValue(id);
  await e(page.locator('.tree')).toHaveCSS('background-color', 'rgb(247, 250, 252)');
  for (const name of ['content', 'sections', '[0]'])
    await page.locator('.tree summary').filter({ hasText: name }).first().click();
  await e(page.locator('.tree')).toContainText(id);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('Auswahl');
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await shot('Auswahl-mobil');
  assert.deepEqual(errors, []);
  console.log(
    'Light collections and developer views under dark OS, model list, conditional request, section URL, JSON tree and narrow viewport passed'
  );
} finally {
  await close();
  await browser.close();
  await db.end();
}
