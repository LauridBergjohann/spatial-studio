// Read-only acceptance check against the local, public site. No editor or delivery credentials.
import { chromium, expect } from '@playwright/test';
import { readFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { canonical, outputs, results, browserSearch } from './discovery.ts';
import { locales, type Fields } from '../src/lib/content.ts';

const site = process.env.WEBSITE_ORIGIN ?? 'http://127.0.0.1:5183';
const media = (process.env.ORIGIN ?? 'http://127.0.0.1:5181') + '/media/';
assert.match(site, /^http:\/\/127\.0\.0\.1:\d+$/);
const baseline: Record<string, string> = process.argv[2]
  ? JSON.parse(await readFile(process.argv[2], 'utf8'))
  : {};
const publicAssets = new Set<string>();
async function json(path: string) {
  const r = await fetch(site + path);
  assert.equal(r.status, 200, path);
  assert.match(r.headers.get('cache-control') ?? '', /no-store/);
  return await r.json();
}
async function checkImages(obj: Fields) {
  for (const [key, value] of Object.entries(obj)) {
    if (value && typeof value === 'object') await checkImages(value);
    if (key !== 'src' && key !== 'srcDark') continue;
    assert.ok(value.startsWith(media));
    if (publicAssets.has(value)) continue;
    const r = await fetch(value);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('cache-control') ?? '', /no-store/);
    assert.ok(r.headers.get('content-type')?.startsWith('image/'));
    assert.ok((await r.arrayBuffer()).byteLength);
    publicAssets.add(value);
  }
}
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
});
try {
  await mkdir('.local/test', { recursive: true });
  const page = await browser.newPage({
    viewport: { width: 1800, height: 1280 },
    reducedMotion: 'reduce'
  });
  const failures: string[] = [];
  page.on('pageerror', (e) => failures.push(e.message));
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (
      u.hostname !== '127.0.0.1' ||
      /^\/(images\/(blog|projects)|assets\/home\/(day|night)\.webp)/.test(u.pathname)
    )
      return route.abort();
    return route.continue();
  });
  const parser = await browser.newPage();
  for (const lang of locales) {
    const path = '/api/pages/blog?lang=' + lang;
    const posts: Fields[] = (await json(path)).magazine.posts;
    const { entries, items } = await outputs(parser, site, lang);
    if (baseline[path]) {
      const old = JSON.parse(baseline[path]).magazine.posts;
      assert.deepEqual(
        posts.map((p) => [p.id, p.href, p.publishedAt, p.updatedAt]),
        old.map((p: Fields) => [p.id, p.href, p.publishedAt, p.updatedAt])
      );
      assert.equal(await (await fetch(site + '/sitemap.xml')).text(), baseline['/sitemap.xml']);
      const feed = '/' + lang + '/blog/feed.xml';
      const withoutMediaPath = (xml: string) =>
        xml.replace(/<media:content url="[^"]+"/g, '<media:content');
      assert.equal(
        withoutMediaPath(await (await fetch(site + feed)).text()),
        withoutMediaPath(baseline[feed])
      );
    }
    assert.deepEqual(
      items.map((i) => i.guid),
      posts.slice(0, 20).map((p) => 'bergjohann.com:' + lang + ':' + p.id)
    );
    if (lang === 'de')
      for (const entry of entries) {
        const url = new URL(entry.url);
        const r = await fetch(site + url.pathname, { redirect: 'manual' });
        assert.equal(r.status, 200, url.pathname);
        await r.arrayBuffer();
      }
    const latest = await json('/api/pages?lang=' + lang);
    assert.deepEqual(
      latest.latestPosts.map((p: Fields) => p.id),
      posts.slice(0, 3).map((p) => p.id)
    );
    await page.goto(site + '/' + lang + '/blog');
    await expect(page.locator('.summary h2')).toHaveText(posts.map((p) => p.title));
    for (const post of posts.slice(0, 3)) {
      const preview = page.locator('.preview-image img[src="' + post.image.src + '"]').first();
      if (await preview.count()) {
        await preview.scrollIntoViewIfNeeded();
        await expect
          .poll(() => preview.evaluate((i: HTMLImageElement) => i.naturalWidth))
          .toBeGreaterThan(0);
      }
    }
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    if (lang === 'de') await page.screenshot({ path: '.local/test/blog03.png' });
    for (const post of posts) {
      const actual = '/api/pages/' + post.href.slice(4) + '?lang=' + lang;
      const detail = await json(actual);
      assert.equal(detail.id, post.id);
      assert.equal(detail.article.title, post.title);
      assert.equal('/' + lang + '/' + detail.slugs[lang], post.href);
      const item = items.find((i) => i.url === canonical + post.href);
      if (item) {
        assert.ok(item.src?.startsWith(media));
        assert.equal(item.src, post.image.src);
        assert.equal(item.alt, post.image.alt);
        assert.equal(item.width, post.image.width);
        assert.equal(item.height, post.image.height);
        assert.equal(item.title, post.title);
        assert.equal(item.description, post.description);
        assert.equal(item.mime, (await fetch(item.src!)).headers.get('content-type'));
        assert.equal(item.date, new Date(post.publishedAt).toUTCString());
        assert.deepEqual(
          item.tags,
          post.tags.map((t: Fields) => t.label)
        );
      }
      assert.equal(
        entries.find((e) => e.url === canonical + post.href)?.date,
        post.updatedAt ?? post.publishedAt
      );
      if (baseline[actual]) {
        const old = JSON.parse(baseline[actual]);
        assert.deepEqual(detail.slugs, old.slugs);
        assert.deepEqual(detail.article.projects, old.article.projects);
        assert.equal(detail.article.teaser?.src, old.article.teaser?.src);
        const clean = (sections: unknown) =>
          JSON.stringify(sections, (k, v) => (['src', 'srcDark'].includes(k) ? 'media' : v));
        assert.deepEqual(
          JSON.parse(clean(detail.sections.slice(0, old.sections.length))),
          JSON.parse(clean(old.sections))
        );
      }
      await checkImages(post.image);
      await checkImages(detail.sections);
      await page.goto(site + post.href);
      await expect(page.locator('h1')).toHaveText(post.title);
      if (detail.article.teaser) {
        await expect(page.locator('.cover video')).toHaveAttribute('poster', post.image.src);
        await expect(page.locator('.cover video source').first()).toHaveAttribute(
          'src',
          detail.article.teaser.src
        );
      } else
        await expect
          .poll(() => page.locator('.cover img').evaluate((img: HTMLImageElement) => img.naturalWidth))
          .toBeGreaterThan(0);
      for (const project of detail.article.projects)
        await expect(page.locator('#blog-links a[href="' + project.href + '"]')).toBeVisible();
      for (const img of await page
        .locator('.ps-media-text img[src*="/media/"],.ps-comparison img[src*="/media/"]')
        .all()) {
        await img.scrollIntoViewIfNeeded();
        await expect
          .poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth))
          .toBeGreaterThan(0);
      }
      if (post.id === 'blog-relaunch') {
        const slider = page.locator('.ps-comparison input');
        const start = Number(await slider.inputValue());
        await slider.press(start === 100 ? 'ArrowLeft' : 'ArrowRight');
        await expect(slider).toHaveValue(String(start === 100 ? 99 : start + 1));
      }
      const other = lang === 'de' ? 'en' : 'de';
      const switcher = page.locator('[data-header-language]:visible a[href*="/' + other + '/"]').first();
      await switcher.click();
      await expect(page).toHaveURL(site + '/' + other + '/' + detail.slugs[other]);
    }
    const queries = new Set([
      'WebSockets',
      'WebGPU',
      'Birka',
      'User Experience',
      ...Object.keys(baseline)
        .filter((k) => k.startsWith('/api/search?lang=' + lang))
        .map((k) => new URL(k, site).searchParams.get('q')!)
    ]);
    for (const q of queries) {
      const found = await results(site, lang, q);
      if (q === 'WebSockets') assert.ok(found.pages.some((p) => p.id === 'blog-relaunch'));
      if (q === 'WebGPU') assert.ok(found.pages.some((p) => p.id === 'blog-spatial-elements-100'));
      if (q === 'Birka') assert.ok(found.pages.some((p) => p.id === 'blog-birka-beta'));
      const ref = baseline['/api/search?lang=' + lang + '&q=' + encodeURIComponent(q)];
      if (ref)
        assert.deepEqual(
          found.pages.map((p) => p.id),
          JSON.parse(ref).pages.map((p: Fields) => p.id),
          q
        );
    }
    await page.goto(site + '/' + lang + '/blog');
    await expect(page.locator('form[role=search] input:visible').first()).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    await browserSearch(page, 'Birka', posts.find((p) => p.id === 'blog-birka-beta')!.href);
    console.log(
      lang,
      posts.length,
      'posts',
      items.length,
      'RSS',
      entries.length,
      'URLs',
      queries.size,
      'queries verified.'
    );
  }
  assert.deepEqual(failures, []);
  console.log(publicAssets.size, 'published assets loaded locally without a Studio session.');
} finally {
  await browser.close();
}
