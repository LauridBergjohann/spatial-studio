import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { db, transaction } from '../src/lib/server/db.ts';
import { owner } from './browser-owner.ts';
import { state } from '../src/lib/server/publication.ts';
import { newModel } from '../src/lib/domain.ts';
import { trans } from '../src/lib/content.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const initial = await transaction(state);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 120000
});
const { page, close } = await owner(browser);
try {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  await page.goto('/sammlungen');
  const measure = async (n: number) => {
    requests.length = 0;
    const start = performance.now();
    const response = page.waitForResponse((r) => new URL(r.url()).pathname === '/collections');
    await page.reload({ waitUntil: 'domcontentloaded' });
    const r = await response;
    const size = (await r.body()).length,
      elapsed = Math.round(performance.now() - start);
    await expect(page.locator('.gallery button')).toHaveCount(n, { timeout: 60000 });
    const timing = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .filter((e) => e.name.endsWith('/collections'))
        .map((e) => [Math.round(e.duration), (e as PerformanceResourceTiming).transferSize])
    );
    assert.equal(requests.filter((x) => x === '/collections').length, 1);
    assert.ok(!requests.some((r) => r.startsWith('/media/') || r.startsWith('/private/')));
    console.log(
      n,
      'rows, bytes',
      size,
      'ms to body',
      elapsed,
      'ms to cards',
      Math.round(performance.now() - start),
      'fetch ms/bytes',
      timing,
      'requests',
      requests.length,
      'thumbs',
      requests.filter((r) => r.startsWith('/thumb/')).length
    );
  };
  await measure(6);
  await transaction(async (c) => {
    const parent = (
      await c.query("SELECT id FROM content_items WHERE kind='catalog' AND source_key='brick-design'")
    ).rows[0].id;
    const rows = Array.from({ length: 1000 }, (_, i) => {
      const key = 'load-' + i,
        d = newModel(parent);
      d.position.slug = trans(key, key);
      d.title = trans('Probe ' + i, 'Demo ' + i);
      d.rank = i;
      return { key, d };
    });
    await c.query(
      `WITH batch AS (
    INSERT INTO content_items(id,kind,origin,source_key,version,format,draft,source_hash)
    SELECT uuidv7(),'page','domain:model',value->>'key',1,2,value->'d',encode(sha256(convert_to(value::text,'UTF8')),'hex') FROM jsonb_array_elements($1::jsonb)
    RETURNING id,kind,source_key
   ) INSERT INTO domain_entries SELECT id,kind,'model',source_key FROM batch`,
      [JSON.stringify(rows)]
    );
  });
  await measure(1006);
  await page.getByLabel('Katalog durchsuchen').fill('Probe 999');
  await expect(page.locator('.gallery button')).toHaveCount(1);
  assert.deepEqual(await transaction(state), initial);
} finally {
  await close();
  await browser.close();
  await db.end();
}
