import assert from 'node:assert/strict';
import { expect, type Page } from '@playwright/test';
import type { Locale } from '../src/lib/content.ts';

export const canonical = 'https://bergjohann.com';
export async function outputs(page: Page, site: string, lang: Locale, studio = true) {
  async function xml(path: string, type: string) {
    const response = await fetch(site + path);
    assert.equal(response.status, 200, path);
    assert.ok(response.headers.get('content-type')?.startsWith(type));
    if (studio) assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    return response.text();
  }
  const feed = '/' + lang + '/blog/feed.xml';
  const [rss, map] = await Promise.all([
    xml(feed, 'application/rss+xml'),
    xml('/sitemap.xml', 'application/xml')
  ]);
  const parsed = await page.evaluate(
    ([rss, map]) => {
      const parse = (source: string) => {
        const doc = new DOMParser().parseFromString(source, 'application/xml');
        if (doc.querySelector('parsererror')) throw Error('XML invalid');
        return doc;
      };
      const channel = parse(rss).querySelector('channel')!;
      const value = (e: Element, tag: string) => e.querySelector(tag)?.textContent;
      return {
        language: value(channel, 'language'),
        self: channel
          .getElementsByTagNameNS('http://www.w3.org/2005/Atom', 'link')[0]
          .getAttribute('href'),
        items: Array.from(channel.querySelectorAll('item'), (item) => {
          const media = item.getElementsByTagNameNS('http://search.yahoo.com/mrss/', 'content')[0];
          return {
            title: value(item, 'title'),
            description: value(item, 'description'),
            url: value(item, 'link'),
            guid: value(item, 'guid'),
            permalink: item.querySelector('guid')?.getAttribute('isPermaLink'),
            date: value(item, 'pubDate'),
            tags: Array.from(item.querySelectorAll('category'), (c) => c.textContent),
            src: media.getAttribute('url'),
            mime: media.getAttribute('type'),
            width: Number(media.getAttribute('width')),
            height: Number(media.getAttribute('height')),
            alt: media.textContent
          };
        }),
        entries: Array.from(parse(map).querySelectorAll('url'), (e) => ({
          url: value(e, 'loc')!,
          date: value(e, 'lastmod')
        }))
      };
    },
    [rss, map]
  );
  assert.equal(parsed.language, lang);
  assert.equal(parsed.self, canonical + feed);
  assert.ok(
    parsed.items.every(
      (item) => item.guid?.startsWith('bergjohann.com:' + lang + ':') && item.permalink === 'false'
    )
  );
  const urls = parsed.entries.map((e) => e.url);
  assert.equal(new Set(urls).size, urls.length);
  for (const u of urls) {
    const link = new URL(u);
    assert.equal(link.origin, canonical);
    assert.ok(!link.search && !link.hash && !link.pathname.includes('/api/'));
  }
  return parsed;
}

export async function results(site: string, lang: Locale, query: string, studio = true) {
  const response = await fetch(site + '/api/search?lang=' + lang + '&q=' + encodeURIComponent(query));
  assert.equal(response.status, 200);
  if (studio) assert.match(response.headers.get('cache-control') ?? '', /no-store/);
  const hits = (await response.json()) as {
    pages: { id: string; href: string; label: string; image: string }[];
    models: { id: string }[];
  };
  assert.equal(hits.pages.length, new Set(hits.pages.map((h) => h.id)).size);
  return hits;
}

export async function browserSearch(page: Page, query: string, path: string) {
  const input = page.locator('form[role=search] input:visible').first();
  await input.fill(query);
  const link = page.locator('[role=listbox] a[href="' + path + '"]:visible').first();
  await expect(link).toBeVisible({ timeout: 10000 });
  await link.click();
  await expect(page).toHaveURL(new URL(path, page.url()).href);
}
