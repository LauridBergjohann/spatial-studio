// Run only on an isolated, restored copy with its own Studio and website processes.
import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { locales, trans, privateUrl, type Draft, type Locale } from '../src/lib/content.ts';
import { db, transaction, checkConfig } from '../src/lib/server/db.ts';
import { create, save, loadDocument } from '../src/lib/server/editorial.ts';
import { storeImage, bytes } from '../src/lib/server/media.ts';
import { state, rollback, activate, prepare } from '../src/lib/server/publication.ts';
import { canonical, outputs, results } from './discovery.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
checkConfig();
const origin = process.env.ORIGIN!,
  site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(!site.endsWith(':5183'));
const auth = { Authorization: 'Bearer ' + process.env.DELIVERY_KEY };
const http = async (
  url: string,
  expected = 200,
  headers: Record<string, string> = {},
  method = 'GET'
) => {
  const r = await fetch(url, { headers, method, redirect: 'manual' });
  assert.equal(r.status, expected, method + ' ' + url + ' ' + r.status);
  return r;
};
const pack = async (l: Locale, slug: string) =>
  (await http(origin + '/api/v1/posts/' + slug + '?view=page&locale=' + l, 200, auth)).json();
const json = async (l: Locale, slug = '') =>
  (await http(site + '/api/pages' + (slug ? '/' + slug : '') + '?lang=' + l)).json();
const active = () => transaction(state);
const back = async (id: string) => {
  const a = await active();
  await transaction((c) => rollback(c, id, a.generation));
};
const initial = (await db.query('SELECT release_id FROM activations WHERE generation=1')).rows[0]
  .release_id;
assert.equal((await active()).release_id, initial, 'Restore generation 1 before this rehearsal');
const suffix = randomBytes(4).toString('hex');
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
});
const page = await browser.newPage({
  locale: 'de-DE',
  reducedMotion: 'reduce',
  viewport: { width: 1600, height: 910 }
});
const parser = await browser.newPage();
const query = '?tag=a&tag=b&x=%2F';
async function redirect(path: string, target: string, cookie = '', pref = '') {
  for (const method of ['GET', 'HEAD']) {
    const r = await http(
      site + path + query,
      307,
      { cookie: cookie ? 'bergjohann-language=' + cookie : '', 'accept-language': pref },
      method
    );
    assert.equal(r.headers.get('location'), target + query);
    assert.match(r.headers.get('cache-control')!, /private.*no-store/);
    for (const key of [/cookie/i, /accept-language/i]) assert.match(r.headers.get('vary')!, key);
    await http(site + target + query, 200, {}, method);
  }
}
const write = async (d: Draft, v: number, mode: boolean | 'check') => {
  const data = new FormData();
  data.set('draft', JSON.stringify(d));
  data.set('version', String(v));
  return save(d.id, data, mode);
};
try {
  const original = 'blog/b-different-games-birka-bieber';
  const { article: birka } = await pack('de', original);
  const old = '/' + original;
  await redirect(old, '/de/' + original, '', 'de');
  await redirect(old, '/en/' + birka.slugs.en, 'en', 'de');
  await redirect(birka.sharePath, '/de/' + original, 'de', 'en');
  await redirect(birka.sharePath, '/en/' + birka.slugs.en);
  await http(site + '/de/' + original, 200, { cookie: 'bergjohann-language=en' });
  await redirect('/de/projects', '/de/software', 'en', 'en');
  const response = await page.goto(site + old + query + '#birka-beta');
  assert.equal(response?.status(), 200);
  assert.equal(response.request().redirectedFrom()?.redirectedFrom(), null);
  await expect(page).toHaveURL(site + '/de/' + original + query + '#birka-beta');
  await expect(page.locator('#birka-beta')).toBeInViewport({ timeout: 15000 });
  console.log('09 Historical path, language priorities, query, real fragment and single redirect OK');

  const jpg = await sharp({ create: { width: 960, height: 540, channels: 3, background: '#547799' } })
    .jpeg()
    .toBuffer();
  const asset = await transaction((c) => storeImage(jpg, 'sample.jpg', c, 'image/jpeg'));
  const stored = await bytes((await db.query('SELECT * FROM assets WHERE id=$1', [asset.id])).rows[0]);
  const load = async () => {
    const id = await create();
    return (await loadDocument(id)).document.draft;
  };
  const target = await load();
  target.title = trans('Über mich ' + suffix, 'About me ' + suffix);
  target.description = trans('Erster Text', 'First text');
  target.image = { src: privateUrl(asset.id), alt: trans('Blau', 'Blue') };
  target.tags = ['software'];
  target.projectIds = ['spatial-elements'];
  target.sections = [
    {
      id: 'sample',
      type: 'richText',
      title: trans('Beispiel', 'Example'),
      aliases: ['earlier'],
      blocks: [{ type: 'paragraph', text: trans('Morgen' + suffix, 'Morning' + suffix) }]
    }
  ];
  const checked = await write(target, 1, 'check');
  await http(origin + '/preview/' + checked.candidate, 401, auth);
  await http(origin + '/media/' + asset.id, 404);
  await http(site + '/de/' + checked.draft.slugs.de, 404);
  await transaction((c) => activate(c, checked.candidate!));
  const link = await load();
  Object.assign(link, {
    title: trans('Verweis ' + suffix, 'Pointer ' + suffix),
    image: target.image,
    description: target.description,
    publishedAt: target.publishedAt
  });
  const ident = (await loadDocument(target.id)).identity;
  const href = {
    type: 'internal',
    targetId: ident,
    anchor: 'earlier',
    query: [
      ['tag', '1'],
      ['tag', '2']
    ]
  };
  link.sections = [
    {
      id: 'references',
      type: 'richText',
      title: trans('Verweise', 'Links'),
      blocks: [{ type: 'paragraph', text: [{ type: 'link', text: 'Studio', href }] }]
    }
  ];
  const linked = await write(link, 1, true);
  assert.deepEqual(
    (await loadDocument(link.id)).document.draft.sections[0].blocks[0].text[0].href,
    href
  );
  const first = (await active()).release_id;
  const a = checked.draft,
    share = (await pack('de', a.slugs.de)).article.sharePath;
  assert.match(share, /^\/go\/[\w-]{10}$/);
  const video = new Map();
  const verify = async (d: Draft) => {
    for (const l of locales) {
      const path = '/' + l + '/' + d.slugs[l];
      const { article, posts } = await pack(l, d.slugs[l]);
      assert.equal(article.title, d.title[l]);
      assert.equal(article.sharePath, share);
      assert.equal(article.imageMime, 'image/jpeg');
      const ids = posts.filter((p: Draft) => [a.id, link.id].includes(p.id)).map((p: Draft) => p.id);
      assert.deepEqual(ids, [a.id, link.id].sort());
      const current = await json(l, d.slugs[l]);
      assert.equal(current.sharePath, share);
      assert.ok(current.relatedPosts.length);
      assert.equal(current.slugs[l], d.slugs[l]);
      for (const rows of [(await json(l)).latestPosts, (await json(l, 'blog')).magazine.posts])
        assert.ok(rows.some((p: any) => p.href === path && p.title === article.title));
      const target = (await pack(l, linked.draft.slugs[l])).article.sections[0].blocks[0].text[0].href;
      assert.equal(target, path + '?tag=1&tag=2#sample');
      await http(site + target);
      const spatial = posts.find((p: Draft) => p.teaserFrom === 'spatial-elements');
      const teaser = (await json(l, spatial.slug)).article.teaser;
      assert.ok(teaser.src && teaser.poster);
      if (video.has(l)) assert.deepEqual(teaser, video.get(l));
      else video.set(l, teaser);
      const img = await http(article.image.src);
      assert.equal(img.headers.get('content-type'), 'image/jpeg');
      assert.deepEqual(Buffer.from(await img.arrayBuffer()), stored);
      const { entries, items } = await outputs(parser, site, l);
      assert.ok(entries.some((e) => e.url === canonical + path));
      assert.ok(
        items.some(
          (i) =>
            i.guid === 'bergjohann.com:' + l + ':' + a.id &&
            i.url === canonical + path &&
            i.title === article.title
        )
      );
      assert.ok(
        (await results(site, l, d.sections[0].blocks[0].text[l])).pages.some((p) => p.href === path)
      );
      await page.goto(site + path);
      await expect(page.locator('h1')).toHaveText(d.title[l]);
      await expect(page.locator('.cover img')).toHaveAttribute('src', article.image.src);
      const other = l === 'de' ? 'en' : 'de';
      await page
        .locator('[data-header-language]:visible a[href*="/' + other + '"]')
        .first()
        .click();
      await expect(page).toHaveURL(site + '/' + other + '/' + d.slugs[other]);
    }
    console.log(
      '12 Delivery, ordering, links, home, detail, recommendations, video, image, language, search and XML OK'
    );
  };
  await verify(a);
  const changed = structuredClone(a);
  changed.title = trans('Zweiter Text ' + suffix, 'Second text ' + suffix);
  changed.sections[0].blocks[0].text = trans('Abend' + suffix, 'Evening' + suffix);
  const draft = await write(changed, 2, false);
  assert.deepEqual(draft.draft.slugs, a.slugs);
  await write(link, 2, true);
  await verify(a);
  const slugs = [a.slugs];
  let v = draft.version;
  for (const n of ['b', 'c']) {
    changed.slugMode = { de: 'manual', en: 'manual' };
    changed.slugs = trans('blog/muster-' + suffix + '-' + n, 'blog/example-' + suffix + '-' + n);
    const row = await write(changed, v, true);
    v = row.version;
    assert.deepEqual((await loadDocument(a.id)).document.draft.slugs, changed.slugs);
    slugs.push(changed.slugs);
    await verify(changed);
  }
  for (const l of locales) {
    const path = '/' + l + '/' + changed.slugs[l];
    for (const p of slugs.slice(0, 2))
      await redirect('/' + l + '/' + p[l], path, l === 'de' ? 'en' : 'de');
    await redirect(share, path, l);
  }
  await page.goto(site + share + '#earlier');
  await expect(page.locator('#earlier')).toHaveCount(1);
  await expect(page.locator('#sample')).toBeInViewport();
  const stamp = async () =>
    Promise.all(
      locales.map(async (l) => {
        const { article } = await pack(l, changed.slugs[l]);
        const xml = await outputs(parser, site, l);
        const item = xml.items.find((i) => i.guid === 'bergjohann.com:' + l + ':' + a.id);
        const entry = xml.entries.find((e) => e.url === canonical + '/' + l + '/' + changed.slugs[l]);
        assert.ok(item && entry && article.updatedAt);
        return [
          article.publishedAt,
          article.updatedAt,
          article.sharePath,
          article.slugs,
          item.guid,
          item.date,
          entry.date
        ];
      })
    );
  const stamps = await stamp();
  const linkDoc = await loadDocument(link.id);
  for (const remove of [true, false]) {
    await transaction(async (c) =>
      activate(
        c,
        await prepare(c, [
          { id: ident, version: v, remove },
          { id: linkDoc.identity, version: linkDoc.document.version, remove }
        ])
      )
    );
    if (remove) await http(site + share, 404);
  }
  assert.deepEqual(await stamp(), stamps);
  console.log('R3 DE/EN restoration of timestamps, GUIDs, pubDate, lastmod, slugs and share key OK');
  await back(first);
  await verify(a);
  await redirect('/de/' + changed.slugs.de, '/de/' + a.slugs.de);
  const other = await loadDocument(link.id);
  const withdrawn = await transaction((c) =>
    prepare(c, [
      { id: other.identity, version: other.document.version, remove: true },
      { id: ident, version: v, remove: true }
    ])
  );
  await transaction((c) => activate(c, withdrawn));
  await http(site + share, 404);
  await http(site + '/de/' + a.slugs.de, 404);
  await http(origin + '/media/' + asset.id, 200);
  await back(first);
  await redirect(share, '/de/' + a.slugs.de, 'de');
  console.log(
    '07–08 Permanent claims, two renames, draft exclusion, withdrawal, reactivation and rollback OK'
  );
} finally {
  await browser.close();
  if ((await active()).release_id !== initial) await back(initial);
  await db.end();
}
