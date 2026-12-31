import { chromium, expect } from '@playwright/test';
import { join, isAbsolute } from 'node:path';
import assert from 'node:assert/strict';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const grid = await (await fetch(site + '/api/models?lang=de')).json();
assert.equal(grid.models.length, 7);
const model = grid.models.at(-1);
const detail = await (await fetch(site + '/api/models/' + model.id + '?lang=de')).json();
const shots = process.env.TEST_SHOTS;
if (shots) assert.ok(isAbsolute(shots));
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 120000
});
const p = await browser.newPage({ viewport: { width: 1600, height: 940 }, reducedMotion: 'reduce' });
const e = expect.configure({ timeout: 50000 });
const problems: string[] = [];
p.on('pageerror', (err) => problems.push(err.message));
p.on('response', (r) => {
  if (r.status() >= 400) problems.push(r.status() + ' ' + new URL(r.url()).pathname);
});
await p.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
p.setDefaultTimeout(50000);
try {
  const index = site + grid.scene.href;
  await p.goto(index + '#brick-builds', { waitUntil: 'domcontentloaded' });
  const link = p.locator('#brick-builds a[href="' + model.href + '"]').first();
  await e(link).toBeVisible();
  await link.focus();
  await p.keyboard.press('Enter');
  await e(p).toHaveURL(site + model.href);
  await e(p.locator('h1')).toContainText(model.name);
  await p.goBack();
  await e(link).toBeVisible();
  const target = site + model.href + '?a=1&a=2#assembly-instructions';
  await p.goto(target, { waitUntil: 'domcontentloaded' });
  const other = site + '/en/' + detail.slugs.en + '?a=1&a=2#assembly-instructions';
  const lang = p.locator('[data-header-language]:visible a[href*="/en/"]').first();
  await e(lang).toHaveAttribute('href', other.slice(site.length));
  await lang.click();
  await e(p).toHaveURL(other);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.emulateMedia({ colorScheme: 'dark' });
  await p.goto(site + '/en/' + detail.slugs.en + '#parts-list', { waitUntil: 'domcontentloaded' });
  await e(p.locator('#parts-list')).toBeVisible();
  await e(p.locator('a[download][href="' + detail.downloads.xml + '"]').first()).toBeAttached();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  if (shots) await p.screenshot({ path: join(shots, '13-Modell-Mobil.png') });
  assert.deepEqual(problems, []);
  console.log(
    'Seventh model via keyboard, Back, fragment and parameter retention, EN, mobile poster, downloads and dark appearance'
  );
} catch (e) {
  if (shots) await p.screenshot({ path: join(shots, 'journey-debug.png') });
  console.log(problems.slice(0, 5));
  throw e;
} finally {
  await browser.close();
}
