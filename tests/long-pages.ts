import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { owner } from './browser-owner.ts';
import { db } from '../src/lib/server/db.ts';
import type { Fields } from '../src/lib/content.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
});
const { page, close } = await owner(browser);
const e = expect.configure({ timeout: 40000 });
page.setDefaultTimeout(45000);
try {
  for (const key of ['career', 'publications']) {
    const { id, draft } = (
      await db.query('select id,draft from content_items where source_key=$1', [key])
    ).rows[0];
    const section = draft.sections.find(
      (x: Fields) => x.type === 'timeline' || x.media?.kind === 'document'
    );
    const start = performance.now();
    await page.goto('/seiten?id=' + id + '&section=' + section.id);
    await e(
      page
        .locator('#section-' + section.id)
        .getByLabel('Titel der Section', { exact: true })
        .first()
    ).toBeVisible();
    const elapsed = performance.now() - start;
    await page.getByRole('button', { name: 'Gliederung', exact: true }).click();
    await e(page.locator('.tree-row')).toHaveCount(draft.sections.length);
    const last = page.locator('.tree-row').last();
    await last.focus();
    await page.keyboard.press('Enter');
    await e(last).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'EN', exact: true }).click();
    const info = await page.evaluate(() => {
      const rows = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const api = rows.filter((x) => new URL(x.name).pathname === '/structure');
      return {
        requests: rows.length,
        bytes: rows.reduce((s, x) => s + x.transferSize, 0),
        api: api.length,
        apiBytes: api.reduce((s, x) => s + x.encodedBodySize, 0),
        files: rows.filter((x) => x.name.includes('/private/')).length
      };
    });
    console.log(key, Math.round(elapsed), 'ms', draft.sections.length, 'sections', info);
    assert.ok(info.api >= 2 && info.api <= 3);
  }
  const w = await browser.newPage({ viewport: { width: 1366, height: 850 }, reducedMotion: 'reduce' });
  w.setDefaultTimeout(50000);
  await w.route('**/*', (r) =>
    new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort()
  );
  for (const l of ['de', 'en']) {
    const path = '/' + l + '/' + (l === 'de' ? 'modellbau' : 'model-making');
    await w.goto(site + path, { waitUntil: 'domcontentloaded' });
    const link = w.locator('a[href="' + path + '/brick-design"]:visible').last();
    await e(link).toBeVisible();
    await w.evaluate(() => {
      document.documentElement.dataset.journey = 'same';
    });
    await link.focus();
    await w.keyboard.press('Enter');
    await e(w).toHaveURL(site + path + '/brick-design');
    await e(w.locator('#brick-builds')).toBeVisible();
    await w.goBack();
    await e(w).toHaveURL(site + path);
    await e(w.locator('#model-topics')).toBeVisible();
    assert.equal(await w.evaluate(() => document.documentElement.dataset.journey), 'same');
    console.log(l, 'model scene, grid, keyboard navigation and Back in one document');
  }
} finally {
  await close();
  await browser.close();
  await db.end();
}
