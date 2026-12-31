import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 180000
});
const e = expect.configure({ timeout: 50000 });
const p = await browser.newPage({
  baseURL: site,
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
  hasTouch: true
});
const errors: string[] = [];
p.on('pageerror', (err) => errors.push(err.message));
p.on('response', (r) => {
  if (r.status() >= 400) errors.push(new URL(r.url()).pathname);
});
p.setDefaultTimeout(75000);
const noFlight = async () =>
  e(p.locator('[data-hero-journey],[data-portal-flight],[data-spatial-html-flight]')).toHaveCount(0);
try {
  await p.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await p.goto('/de');
  await e(p.locator('.spatial-hero .poster')).toBeVisible();
  const software = p.locator('.window.software');
  await e(software).toBeVisible();
  await software.tap();
  await e(p).toHaveURL(site + '/de/software');
  await e(p.locator('[data-spatial-surface] a')).toHaveCount(3);
  await noFlight();
  await p.goBack();
  await e(software).toBeVisible();
  const posts = p.locator('.window.blog a.row');
  for (const i of [0, 1]) {
    const a = posts.nth(i),
      target = await a.getAttribute('data-article');
    const url = await a.getAttribute('href');
    await a.press('Enter');
    await e(p).toHaveURL(site + url);
    await e(p.locator('[data-spatial-html-target="' + target + '"]')).toHaveCount(1);
    await noFlight();
    await p.goBack();
    await e(posts.first()).toBeVisible();
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.emulateMedia({ colorScheme: 'dark' });
  const english = await p.goto('/en');
  assert.equal(english?.status(), 200);
  assert.deepEqual(errors, []);
  const link = p.locator('#welcome a[href="/en/workshop"]');
  await e(link).toBeVisible();
  await link.focus();
  await e(link).toBeFocused();
  await p.keyboard.press('Enter');
  await e(p).toHaveURL(site + '/en/workshop');
  await p.goBack();
  await e(link).toBeVisible();
  await p.goForward();
  await e(p).toHaveURL(site + '/en/workshop');
  await p.goto('/de/ueber-mich/hobbies#hobbies-cycling');
  await e(p.locator('#hobbies-cycling')).toBeInViewport();
  await noFlight();
  await p.goto('/de');
  const filtered = p.locator('#welcome a[href*="tag=ux"]');
  await filtered.tap();
  await e(p).toHaveURL(site + '/de/blog?tag=ux&tag=ui');
  await e(p.locator('#blog-filters button[aria-pressed=true]')).toHaveCount(2);
  await p.goBack();
  await e(filtered).toBeVisible();
  let release!: () => void, started!: () => void;
  const loading = new Promise<void>((r) => (started = r)),
    pending = new Promise<void>((r) => (release = r));
  await p.route('**/api/pages/software?*', async (r) => {
    started();
    await pending;
    await r.continue().catch(() => {});
  });
  const first = p.locator('#welcome a[href="/de/software"]').first();
  await first.click({ noWaitAfter: true });
  try {
    await Promise.race([
      loading,
      new Promise((_, fail) => setTimeout(() => fail(Error('request missing')), 30000).unref())
    ]);
    await p.locator('#welcome a[href="/de/werkstatt"]').evaluate((a: HTMLAnchorElement) => {
      a.click();
      a.click();
    });
  } finally {
    release();
  }
  await e(p).toHaveURL(site + '/de/werkstatt');
  await e(p.locator('h1')).toHaveCount(1);
  await noFlight();
  assert.deepEqual(errors, []);
  const plain = await browser.newPage({
    javaScriptEnabled: false,
    baseURL: site,
    colorScheme: 'dark',
    viewport: { width: 1440, height: 900 }
  });
  await plain.goto('/en');
  assert.equal(
    new URL((await plain.locator('.window.blog a.bar').getAttribute('href'))!, plain.url()).href,
    site + '/en/blog'
  );
  await plain.locator('#welcome a[href$="/en/workshop"]').click();
  await e(plain).toHaveURL(site + '/en/workshop');
  console.log(
    'Native links, two article targets, keyboard, touch, portal fallback, Back/Forward, portrait, fragment, multiple tags, cancellation and repeated intent passed'
  );
} finally {
  await browser.close();
}
