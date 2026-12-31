import assert from 'node:assert/strict';
import { chromium, expect, type Locator } from '@playwright/test';
import { join, isAbsolute } from 'node:path';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!,
  shots = process.env.TEST_SHOTS;
if (shots) assert.ok(isAbsolute(shots));
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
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
const ctx = await browser.newContext({
  baseURL: site,
  viewport: { width: 932, height: 666 },
  deviceScaleFactor: 0.5,
  hasTouch: true
});
const p = await ctx.newPage();
const controlled = process.env.STAGE_CLOCK === 'step';
let advancing = false;
let stepping: Promise<void> | undefined;
if (controlled) await p.clock.install();
async function advance() {
  while (advancing) {
    await p.clock.fastForward(36);
    await p.waitForTimeout(300);
  }
}
p.setDefaultTimeout(90000);
const e = expect.configure({ timeout: 180000 });
const issues: string[] = [],
  glbs = new Set<string>();
p.on('pageerror', (err) => {
  console.log('error', err.message.slice(0, 200));
  issues.push(err.message);
});
p.on('console', (m) => {
  if (['warning', 'error'].includes(m.type()) && /webgpu|error|fail|decoder|missing/i.test(m.text()))
    console.log(m.type(), m.text().slice(0, 130));
});
p.on('response', (r) => {
  if (r.status() >= 400) issues.push(r.status() + ' ' + new URL(r.url()).pathname);
  if (r.headers()['content-type'] === 'model/gltf-binary') glbs.add(r.url());
});
await p.addInitScript(() => {
  const series: string[] = [];
  Object.assign(window, { series });
  const mark = (n: Element) => {
    if (!(n instanceof HTMLElement)) return;
    const d = n.dataset;
    const value = d.heroJourney
      ? '3d/' +
        d.heroJourney +
        '/' +
        d.heroDirection +
        '/' +
        (Number(d.progress) > 0.85 ? 'end' : Number(d.progress) > 0.08 ? 'middle' : 'start')
      : d.portalFlight
        ? 'portal/' + d.portalFlight
        : d.spatialHtmlFlight
          ? 'html/' + d.spatialHtmlFlight + (n.hasAttribute('data-html-return') ? '/back' : '')
          : n.hasAttribute('data-spatial-flight')
            ? 'detail'
            : '';
    if (value && series.at(-1) !== value && series.length < 500) series.push(value);
  };
  new MutationObserver((list) => {
    for (const x of list) {
      if (x.target instanceof Element) mark(x.target);
      for (const a of x.addedNodes) if (a instanceof HTMLElement) mark(a);
    }
  }).observe(document, {
    subtree: true,
    attributes: true,
    childList: true,
    attributeFilter: [
      'data-progress',
      'data-portal-flight',
      'data-spatial-flight',
      'data-spatial-html-flight',
      'data-html-return'
    ]
  });
});
const frames = async () => p.evaluate(() => (window as Window & { series?: string[] }).series ?? []);
const reset = async () =>
  p.evaluate(() => {
    (window as Window & { series?: string[] }).series?.splice(0);
  });
const ready = async () => {
  await e(p.locator('.spatial-hero[data-ready="true"] canvas.loaded').first()).toBeVisible({
    timeout: 260000
  });
  await e(
    p.locator(
      '[data-hero-journey],[data-portal-flight],[data-spatial-html-flight],html[data-spatial-flight]'
    )
  ).toHaveCount(0);
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
};
const get = async (path: string) => {
  const t = Date.now();
  await p.goto(path, { waitUntil: 'domcontentloaded' });
  await ready();
  console.log('ready', path, Date.now() - t, 'ms', glbs.size, 'geometries');
};
const ctrl = async (a: Locator) => {
  const href = await a.getAttribute('href');
  assert.ok(href);
  await a.evaluate((link: HTMLElement) => link.focus({ preventScroll: true }));
  console.log('trigger', href, await p.evaluate(() => scrollY));
  await p.keyboard.press('Enter');
  await e(p).toHaveURL(new URL(href, p.url()).href);
  return href;
};
const home = '/de',
  bench = '/de/modellbau',
  garage = '/de/werkstatt',
  bricks = bench + '/brick-design';
let tracing = false;
async function trace(key: string, work: () => Promise<void>) {
  if (
    !shots ||
    ![
      'Fahrt-vw-t3-california',
      'Portal-software',
      'Portal-sailing',
      'Portal-blog',
      'Portal-article'
    ].includes(key)
  )
    return work();
  await ctx.tracing.start({ screenshots: true, snapshots: false, sources: false });
  tracing = true;
  try {
    await work();
  } finally {
    await ctx.tracing.stop({ path: join(shots, key + '.zip') });
    tracing = false;
  }
}
const run = process.env.TRANSITIONS ?? 'all';
const wants = (n: string) => run === 'all' || run.split(',').includes(n);
try {
  await get(run === 'ordinary' ? garage : home);
  console.log('GPU', await p.evaluate(() => !!navigator.gpu));
  if (shots && !controlled) await p.screenshot({ path: join(shots, 'Web-3D.png') });
  if (controlled) {
    await p.clock.pauseAt(new Date((await p.evaluate(() => Date.now())) + 6000));
    advancing = true;
    stepping = advance().catch((err) => console.log('clock stopped', err.message.slice(0, 63)));
    console.log(hardware ? 'Chrome' : 'SwiftShader', 'clock in steps');
  }
  for (const [from, to, id] of [
    [home, garage, 'vw-t3-california'],
    [home, bench, 'transmitter'],
    [home, '/de/ueber-mich/werdegang', 'porsche'],
    [home, bricks, 'bricks'],
    [bench, bricks, 'bricks']
  ] as const) {
    const name = from === bench ? 'bench' : id;
    if (!wants(name)) continue;
    if (p.url() !== site + from) await get(from);
    await trace('Fahrt-' + name, async () => {
      await reset();
      const a = p.locator('a[data-hero-link][href="' + to + '"]').first();
      await ctrl(a);
      console.log('arrived', to);
      await e.poll(frames, { timeout: 135000 }).toContain('3d/' + id + '/out/end');
      await ready();
      const first = await frames();
      console.log('forward', name, first.slice(-6));
      assert.ok(first.some((x) => x.startsWith('3d/' + id + '/out/')));
      await reset();
      await p.goBack();
      await e(p).toHaveURL(site + from);
      await e.poll(frames, { timeout: 135000 }).toContain('3d/' + id + '/in/end');
      await ready();
      const back = await frames();
      console.log('back', name, back.slice(-6));
      assert.ok(back.some((x) => x.startsWith('3d/' + id + '/in/')));
    });
  }
  if (wants('ordinary')) {
    await p.setViewportSize({ width: 1550, height: 670 });
    if (p.url() !== site + garage) await get(garage);
    await reset();
    await ctrl(p.locator('.site-header a[href="' + bench + '"]:visible').first());
    await ready();
    assert.ok(!(await frames()).some((v) => v.startsWith('3d/')));
    await p.goBack();
    await e(p).toHaveURL(site + garage);
    await e(p.locator('a[data-hero-link]')).toHaveCount(1);
    await ready();
    assert.ok(!(await frames()).some((v) => v.startsWith('3d/')));
    await reset();
    await ctrl(p.locator('a[data-hero-link][href$="/vw-t3-california"]'));
    await e(p.locator('h1')).toHaveCount(1);
    await e(p.locator('#vw-t3-california-intro figure')).toHaveCount(3);
    console.log('detail', await frames());
    assert.ok((await frames()).includes('detail'));
    await reset();
    await p.goBack();
    await e(p).toHaveURL(site + garage);
    await ready();
    console.log('detail back', await frames());
    assert.ok((await frames()).includes('detail'));
  }
  const profiles = ['sailing', 'cycling', 'aviation', 'software', 'blog', 'article', 'second'];
  if (profiles.some(wants)) {
    await p.setViewportSize({ width: 932, height: 666 });
    if (p.url() !== site + home) await get(home);
  }
  for (const key of profiles) {
    if (!wants(key)) continue;
    await ready();
    await trace('Portal-' + key, async () => {
      const software = key === 'software',
        post = key === 'article' || key === 'second',
        photo = !software && !post && key !== 'blog';
      const a = software
        ? p.locator('.window.software')
        : post
          ? p.locator('.window.blog a.row').nth(key === 'second' ? 1 : 0)
          : photo
            ? p.locator('a[data-hero-placement="' + key + '"]')
            : p.locator('.window.blog a.bar');
      const target = post ? await a.getAttribute('data-article') : photo ? key : 'blog-overview';
      if (software)
        await e(p.locator('[data-portal-decoded]').first()).toHaveAttribute(
          'data-portal-decoded',
          'true'
        );
      await reset();
      await ctrl(a);
      console.log('arrived', key, await frames());
      const dest = software
        ? '[data-portal-item]'
        : photo
          ? '#hobbies-' + key
          : '[data-spatial-html-target="' + target + '"]';
      const moved = (v: string[]) =>
        v.some((x) => x.startsWith(software ? 'portal/forward' : 'html/' + target));
      await e.poll(async () => moved(await frames()), { timeout: 180000 }).toBe(true);
      await e(p.locator(dest)).toHaveCount(1);
      await e(p.locator('[data-spatial-html-flight],[data-portal-flight]')).toHaveCount(0);
      if (photo) await e(p.locator(dest + ' img').first()).toBeInViewport();
      if (software) await e(p.locator('[data-spatial-surface] a')).toHaveCount(3);
      if (post)
        for (const part of ['image', 'title', 'description'])
          await e(p.locator('[data-spatial-transition-key="' + target + '-' + part + '"]')).toHaveCount(
            1
          );
      const first = await frames();
      console.log('to', key, first.slice(-5));
      assert.ok(first.some((x) => x.startsWith(software ? 'portal/forward' : 'html/' + target)));
      await reset();
      await p.goBack();
      await e(p).toHaveURL(site + home);
      await e
        .poll(
          async () => (await frames()).some((x) => x.startsWith(software ? 'portal/return' : 'html/')),
          { timeout: 130000 }
        )
        .toBe(true);
      await ready();
      const back = await frames();
      console.log('return', key, back.slice(-5));
      assert.ok(back.some((x) => x.startsWith(software ? 'portal/return' : 'html/')));
    });
  }
  assert.deepEqual(issues, []);
} catch (err) {
  console.log(
    'Failed',
    p.url(),
    issues.slice(0, 6),
    await frames().catch(() => []),
    glbs.size,
    await p
      .locator('.spatial-hero')
      .first()
      .evaluate((h) => h.outerHTML.slice(0, 300), undefined, { timeout: 2400 })
      .catch(() => '')
  );
  if (shots)
    await p.screenshot({ path: join(shots, 'Fahrt-Fehler.png'), timeout: 10000 }).catch(() => {});
  throw err;
} finally {
  advancing = false;
  await stepping;
  if (tracing) await ctx.tracing.stop();
  await ctx.close();
  await browser.close();
}
