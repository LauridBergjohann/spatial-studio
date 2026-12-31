import assert from 'node:assert/strict';
import { spatialHeroFrom } from '@spatial-elements/core';
import type { Fields } from '../src/lib/content.ts';
import { chromium, expect } from '@playwright/test';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 180000
});
const matrix = process.env.SPATIAL_MATRIX === 'yes';
const received = new Set<string>();
async function json(path: string) {
  const r = await fetch(site + path);
  assert.equal(r.status, 200, path);
  return await r.json();
}
try {
  for (const l of ['de', 'en']) {
    const home = (await json('/api/pages?lang=' + l)).spatial;
    assert.ok(home);
    const portal = home.portal;
    assert.deepEqual(
      [portal.light.length, portal.dark.length, portal.projects.length, portal.depth.length],
      [7, 7, 3, 6]
    );
    assert.equal(home.surfaces.length, 2);
    const paths = [
      home.scene.href,
      ...home.rules.filter((r: Fields) => r.profile === 'scene').map((r: Fields) => r.href)
    ];
    const models = await json('/api/models?lang=' + l);
    assert.equal(paths.length, 5);
    const count: number[] = [];
    for (const path of paths) {
      const scene =
        path === models.scene.href
          ? models.scene
          : path === paths[0]
            ? home.scene
            : (await json('/api/pages/' + path.slice(4) + '?lang=' + l)).spatial.scene;
      const hero = spatialHeroFrom(scene);
      assert.equal(scene.href, path);
      count.push(hero.elements!.length);
      for (const p of scene.placements) {
        const f = p.object.geometry.low.url;
        assert.ok(f.startsWith(process.env.ORIGIN + '/media/'), p.id);
        received.add(f);
      }
      assert.ok(scene.environment.hdr.includes('/media/'));
      assert.ok(/\.(?:hdr|loghdr\.webp)$/.test(scene.environment.hdr));
    }
    assert.deepEqual(
      count.sort((a, b) => a - b),
      [1, 4, 6, 7, 11]
    );
    const extra = home.rules
      .filter((r: Fields) => ['blog', 'alpine', 'photo'].includes(r.profile))
      .map((r: Fields) => r.href.split('#')[0]);
    for (const path of new Set<string>(extra)) {
      const page = await json('/api/pages/' + path.slice(4) + '?lang=' + l);
      assert.equal(page.returnStage.scene.id, home.scene.id);
    }
    for (const mobile of matrix ? [false, true] : [l === 'en'])
      for (const dark of matrix ? [false, true] : [mobile]) {
        const p = await browser.newPage({
          viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 880 },
          colorScheme: dark ? 'dark' : 'light',
          hasTouch: mobile,
          reducedMotion: 'reduce'
        });
        const problems: string[] = [];
        p.setDefaultTimeout(90000);
        p.on('pageerror', (err) => problems.push(err.message));
        p.on('response', (r) => {
          if (r.status() >= 400) problems.push(r.status() + ' ' + new URL(r.url()).pathname);
        });
        await p.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
        for (const path of new Set<string>([...paths, ...extra, models.models[0].href])) {
          const start = Date.now();
          const res = await p.goto(site + path, { waitUntil: 'domcontentloaded' });
          assert.equal(res?.status(), 200, path);
          await expect(p.locator('h1').first()).toBeAttached({ timeout: 40000 });
          await p.waitForLoadState('load');
          assert.deepEqual(problems, [], path + ' ' + problems.join(','));
          console.log(
            l,
            mobile,
            dark,
            path,
            Date.now() - start,
            await p.evaluate(() =>
              performance
                .getEntriesByType('resource')
                .reduce((n, r) => n + (r as PerformanceResourceTiming).transferSize, 0)
            )
          );
        }
        await p.close();
      }
  }
  console.log('spatial website', received.size);
} finally {
  await browser.close();
}
