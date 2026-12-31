import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { db } from '../src/lib/server/db.ts';
import { verifyBytes } from '../src/lib/server/media.ts';
import { join } from 'node:path';
import type { Fields } from '../src/lib/content.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const origin = process.env.ORIGIN!;
const browser = await chromium.launch({
  timeout: 180000,
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
});
try {
  const id = (await db.query('SELECT release_id FROM spatial_import')).rows[0].release_id;
  const rows = (
    await db.query(
      "SELECT payload FROM release_outputs WHERE release_id=$1 AND locale='de' AND (payload?'spatial' OR payload?'model')",
      [id]
    )
  ).rows;
  const unique = new Map<string, Fields>();
  for (const r of rows)
    JSON.stringify(r.payload, (_k, v) => {
      if (v?.format === 'glb' && v.url) unique.set(v.url, v);
      return v;
    });
  const files = (
    await db.query(
      "SELECT * FROM file_access WHERE id IN (SELECT file_id FROM release_files WHERE release_id=$1) AND allowed AND mime='model/gltf-binary'",
      [id]
    )
  ).rows;
  const paths = new Map<string, string>();
  for (const a of files) {
    const url = origin + '/media/' + a.id;
    if (!unique.has(url)) continue;
    assert.equal(unique.get(url)!.revision, a.digest);
    paths.set(url, await verifyBytes(a));
  }
  assert.ok(paths.size >= 1);
  assert.equal(paths.size, unique.size);
  const page = await browser.newPage();
  page.setDefaultTimeout(180000);
  const calls = new Map<string, number>();
  const three = join(process.cwd(), 'node_modules', 'three');
  const core = join(process.cwd(), 'node_modules', '@spatial-elements', 'core', 'dist');
  await page.route('**/*', async (r) => {
    const url = r.request().url();
    if (!url.startsWith(origin + '/')) return r.abort();
    const k = new URL(url).pathname;
    if (k === '/')
      return r.fulfill({
        contentType: 'text/html',
        body:
          '<script type="importmap">' +
          JSON.stringify({
            imports: { three: '/three/build/three.module.js', 'three/addons/': '/three/examples/jsm/' }
          }) +
          '</script>'
      });
    const file = paths.get(url);
    if (file) {
      calls.set(url, (calls.get(url) ?? 0) + 1);
      return r.fulfill({ path: file, contentType: 'model/gltf-binary' });
    }
    if (!/^\/[A-Za-z0-9._/-]+\.(js|wasm)$/.test(k) || k.includes('..')) return r.abort();
    const path = k.startsWith('/core/')
      ? join(core, k.slice(6))
      : k.startsWith('/three/')
        ? join(three, k.slice(7))
        : k.startsWith('/assets/draco/gltf/')
          ? join(three, 'examples/jsm/libs/draco/gltf', k.split('/').pop()!)
          : '';
    return path ? r.fulfill({ path }) : r.abort();
  });
  await page.goto(origin);
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 120));
  });
  const info = await page.evaluate(
    async (rows) => {
      const file = '/core/catalog/assets/SpatialElementAssetManager.js';
      const { SpatialElementAssetManager } = await import(file);
      const manager = new SpatialElementAssetManager({ maxIdleEntries: 0 });
      let meshes = 0;
      try {
        for (const source of rows) {
          const a = manager.acquire(source),
            b = manager.acquire(source);
          const one = await a.createInstance(),
            two = await b.createInstance();
          if (one.scene === two.scene) throw Error('Shared mutable instance');
          one.scene.traverse((node: { isMesh: boolean }) => {
            if (node.isMesh) meshes++;
          });
          one.dispose();
          two.dispose();
          a.release();
          b.release();
          manager.trim(0);
        }
        const { activeInstances, activeLeases, cachedResources } = manager.getStats();
        return { meshes, activeInstances, activeLeases, cachedResources };
      } finally {
        manager.dispose();
      }
    },
    [...unique.values()]
  );
  assert.ok(info.meshes >= paths.size);
  assert.equal(info.activeInstances + info.activeLeases + info.cachedResources, 0);
  assert.equal(calls.size, paths.size);
  assert.ok([...calls.values()].every((n) => n === 1));
  console.log(
    'Real GLB files decoded',
    paths.size,
    'Draco',
    [...unique.values()].filter((x) => x.requirements?.decoders.includes('draco')).length,
    info
  );
} finally {
  await browser.close();
  await db.end();
}
