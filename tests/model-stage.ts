import { chromium, expect } from '@playwright/test';
import { join, isAbsolute } from 'node:path';
import assert from 'node:assert/strict';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const grid = await (await fetch(site + '/api/models?lang=de')).json();
const shots = process.env.TEST_SHOTS;
if (shots) assert.ok(isAbsolute(shots));
const hardware = process.env.STAGE_BROWSER === 'chrome';
const browser = await chromium.launch({
  channel: hardware ? 'chrome' : undefined,
  args: [
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ...(hardware
      ? []
      : ['--enable-unsafe-webgpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
  ],
  timeout: 180000
});
const e = expect.configure({ timeout: 115000 });
try {
  for (const i of grid.models.length === 7 ? [0, 5, 6] : [0, 5]) {
    const model = grid.models[i];
    const p = await browser.newPage({ viewport: { width: 1366, height: 880 }, reducedMotion: 'reduce' });
    p.setDefaultTimeout(110000);
    const errors: string[] = [],
      files = new Set<string>();
    p.on('pageerror', (err) => errors.push(err.message));
    p.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname);
      if (['model/gltf-binary', 'application/octet-stream'].includes(r.headers()['content-type']))
        files.add(r.url());
    });
    try {
      await p.goto(site + model.href + '#assembly-instructions', { waitUntil: 'domcontentloaded' });
      const button = (name: string) => p.getByRole('button', { name, exact: true });
      await e(button('Interaktiv bauen')).toBeEnabled();
      await button('Interaktiv bauen').click();
      await e(p.locator('.guide h3')).toContainText('Schritt 1/');
      await button('Nächster Bauschritt').click();
      await e(p.locator('.guide h3')).toContainText('Schritt 2/');
      if (shots)
        await p.screenshot({
          path: join(shots, i === 6 ? 'Siebtes-Baufolge.png' : i ? '10-Baufolge.png' : '09-Baufolge.png')
        });
      console.log(i, 'step 2', files.size);
      await p.locator('a[href$="#parts-list"]:visible').first().click();
      const part = p.locator('tbody button[aria-pressed]:visible').first();
      await e(part).toBeEnabled();
      await part.click();
      await e(part).toHaveAttribute('aria-pressed', 'true');
      assert.ok(files.size >= 2);
      console.log(i, 'picked part', files.size, 'files');
      if (shots)
        await p.screenshot({
          path: join(shots, i === 6 ? 'Siebtes-Teile.png' : i ? '12-Teile.png' : '11-Teile.png')
        });
      assert.deepEqual(errors, []);
    } catch (err) {
      console.error('Stage errors', errors.slice(0, 4), files.size);
      if (shots) await p.screenshot({ path: join(shots, 'stage-diagnostic.png') }).catch(() => {});
      throw err;
    } finally {
      await p.close();
    }
  }
} finally {
  await browser.close();
}
