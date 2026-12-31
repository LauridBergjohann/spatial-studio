import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { Fields } from '../src/lib/content.ts';
import { db, reader } from '../src/lib/server/db.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!,
  api = process.env.ORIGIN!,
  key = process.env.DELIVERY_KEY!;
const auth = { Authorization: 'Bearer ' + key };
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const metrics: Record<string, number[][]> = {};
async function get(path: string, status = 200, studio = false) {
  const r = await fetch((studio ? api : site) + path, {
    headers: studio ? auth : {},
    redirect: 'manual'
  });
  assert.equal(r.status, status, path);
  return r;
}
async function json(path: string, name: string, studio = false) {
  const now = performance.now();
  const r = await get(path, 200, studio);
  const body = await r.text();
  (metrics[name] ??= []).push([Buffer.byteLength(body), performance.now() - now]);
  assert.ok(!body.includes(key) && !body.includes('/private/'));
  if (!studio) assert.match(r.headers.get('cache-control') ?? '', /no-store/);
  return JSON.parse(body);
}
const seen = new Set<string>();
try {
  await assert.rejects(reader.query('SELECT * FROM documents'), { code: '42501' });
  const assets = new Map(
    (await db.query('SELECT id,digest,mime FROM assets')).rows.map((a) => [a.id, a])
  );
  async function file(url: string) {
    assert.equal(new URL(url).origin, api);
    const a = assets.get(url.split('/').pop()!);
    assert.ok(a);
    const response = await fetch(url);
    assert.equal(response.status, 200, url);
    assert.equal(response.headers.get('content-type'), a.mime);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(createHash('sha256').update(bytes).digest('hex'), a.digest);
    seen.add(url);
    return bytes;
  }
  const sitemap = await (await get('/sitemap.xml')).text();
  await get('/api/models?lang=fr', 400);
  await get('/api/models/nonexistent?lang=de', 404);
  await get('/api/models/nonexistent?exists', 404);
  await get('/api/v1/site?locale=en&model=x&path=', 400, true);
  for (const l of ['de', 'en']) {
    const frame = await json('/api/v1/site?locale=' + l + '&view=discovery', 'discovery', true);
    assert.equal(frame.modelVersion, 1);
    assert.ok(frame.generation);
    assert.ok(frame.pages.every((p: Fields) => !p.model && !p.models && !p.sections));
    const grid = await json('/api/models?lang=' + l, 'overview');
    assert.equal(grid.models.length, 6);
    assert.ok(!JSON.stringify(grid).includes('"inventory"'));
    const all = grid.scene.placements;
    const placements = grid.content?.spatial ? all.filter((p: Fields) => p.model) : all;
    if (grid.content?.spatial) {
      assert.equal(all.length, 7);
      assert.equal(all.filter((p: Fields) => !p.model).length, 1);
    }
    assert.equal(new Set(placements.map((p: Fields) => JSON.stringify(p.position))).size, 6);
    assert.deepEqual(
      grid.list.map((x: Fields) => x.href),
      placements.map((p: Fields) => p.object.href)
    );
    const feed = await (await get('/' + l + '/blog/feed.xml')).text();
    for (const [i, m] of grid.models.entries()) {
      const p = frame.pages.find((x: Fields) => x.id === m.id);
      assert.equal(m.href, '/' + l + '/' + p.slug);
      const path = '/api/models/' + m.id + '?lang=' + l;
      assert.ok((await json(path + '&exists', 'exists')).exists);
      const d = await json(path, 'detail');
      assert.equal(d.content.sharePath, p.sharePath);
      assert.equal(d.breadcrumb.at(-1).label, d.name);
      assert.equal(d.element.geometry.low.url, m.geometry);
      assert.equal(placements[i].model ?? placements[i].id, m.id);
      const search = await json('/api/search?lang=' + l + '&q=' + encodeURIComponent(m.name), 'search');
      assert.equal(search.models.filter((v: Fields) => v.href === m.href).length, 1);
      assert.equal(sitemap.split(m.href + '</loc>').length, 2);
      assert.ok(!feed.includes('<link>https://bergjohann.com' + m.href + '</link>'));
      const html = await (await get(m.href)).text();
      assert.ok(
        html.includes('assembly-instructions') && html.includes('parts-list') && !html.includes(key)
      );
      const inspection = JSON.parse((await file(d.inventory)).toString());
      assert.equal(inspection.definition.assemblySteps.length, d.steps);
      assert.equal(
        inspection.rows.reduce((s: number, r: Fields) => s + r.quantity, 0),
        d.bricks
      );
      assert.equal(d.guide.pages.length, 7);
      assert.deepEqual(Object.keys(d.downloads).sort(), ['csv', 'pdf', 'xml']);
      if (l === 'de') {
        assert.equal((await file(d.downloads.pdf)).subarray(0, 5).toString(), '%PDF-');
        for (const f of [
          d.downloads.xml,
          d.downloads.csv,
          d.targets,
          m.geometry,
          d.element.geometry.high.url,
          placements[i].object.geometry.preview.url,
          m.image,
          ...d.guide.pages.map((v: Fields) => v.src),
          ...d.element.media
            .slice(1)
            .flatMap((v: Fields) => [v.src, v.thumbnail, v.small])
            .filter(Boolean)
        ])
          if (!seen.has(f)) await file(f);
      }
    }
  }
  console.log('Checked files', seen.size);
} finally {
  for (const [n, s] of Object.entries(metrics))
    console.log(
      n,
      s.length,
      'calls, mean bytes and ms',
      ...[0, 1].map((i) => Math.round(s.reduce((a, r) => a + r[i], 0) / s.length))
    );
  await Promise.all([db.end(), reader.end()]);
}
