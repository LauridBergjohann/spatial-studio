import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { owner } from './browser-owner.ts';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, rollback } from '../src/lib/server/publication.ts';
import { outputs, results } from './discovery.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 120000
});
const { page, close } = await owner(browser);

const initial = await transaction(state);
const back = (id: string) => transaction(async (c) => rollback(c, id, (await state(c)).generation));
const get = async (url: string) => {
  const response = await fetch(site + url);
  assert.equal(response.status, 200, url);
  return response;
};
try {
  let bytes = 0,
    rendered = 0;
  const docs = (
    await db.query(
      "SELECT kind,locale,path,payload FROM delivery_pages WHERE kind<>'menu' order by locale,path"
    )
  ).rows;
  for (const lang of ['de', 'en'] as const) {
    const all = docs.filter((x) => x.locale === lang);
    assert.equal(all.filter((x) => x.payload.template === 'standard').length, 20);
    const shell = await (await get('/api/site?lang=' + lang)).json();
    assert.ok(shell.messages.editorial && shell.navigation.length && shell.footer.length);
    const url = (path: string) => '/' + lang + (path ? '/' + path : '');
    for (const { path, kind, payload: p } of all) {
      const route = url(path);
      if (p.template !== 'model') {
        const c = await (await get('/api/pages' + (path ? '/' + path : '') + '?lang=' + lang)).json();
        assert.equal(c.id, p.id, route);
        assert.equal(c.title, p.title, route);
        if (kind !== 'post') {
          assert.deepEqual(
            c.sections.map((x: { id: string }) => x.id),
            p.sections.map((x: { id: string }) => x.id),
            route
          );
          assert.deepEqual(c.breadcrumbs, p.breadcrumbs);
          assert.deepEqual(c.shell.messages, shell.messages);
        }
      }
      const html = await (await get(route)).text();
      bytes += Buffer.byteLength(html);
      rendered++;
      const brief = await page.evaluate((html) => {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        return {
          h: doc.querySelectorAll('h1').length,
          canonical: doc.querySelector('link[rel=canonical]')?.getAttribute('href'),
          lang: doc.querySelectorAll('link[hreflang]').length,
          grid: doc.querySelectorAll('#brick-builds').length
        };
      }, html);
      assert.ok(
        brief.h === 1 && brief.canonical?.endsWith(route) && brief.lang >= 2,
        route + ' ' + JSON.stringify(brief)
      );
      if (p.id === 'brick-design') assert.equal(brief.grid, 1);
    }
    await outputs(page, site, lang);
    assert.ok((await results(site, lang, 'blog')).pages.length);
    const models = await (await get('/api/models?lang=' + lang)).json();
    assert.equal(models.list.length, all.filter((x) => x.payload.template === 'model').length);
    const publication = all.find((x) => x.payload.id === 'publications')!;
    await page.goto(site + url(publication.path), { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1')).toBeVisible();
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => document.activeElement?.matches(':focus-visible')));
    console.log(
      lang,
      all.length,
      'HTML, metadata, anchors, models, sections, labels, keyboard, feeds, sitemap, search'
    );
  }
  console.log(rendered, 'documents, SSR bytes', bytes);
  if (process.env.TEST_BACK === 'yes') {
    const old = (await db.query('select release_id from activations where generation=3')).rows[0];
    assert.ok(old);
    try {
      await back(old.release_id);
      for (const lang of ['de', 'en']) {
        const home = await (await get('/api/pages?lang=' + lang)).json();
        assert.equal(home.template, 'existing');
        assert.ok(home.sections.length);
        await get('/' + lang);
        await get('/' + lang + '/blog');
      }
    } finally {
      await back(initial.release_id);
    }
    assert.equal((await (await get('/api/pages?lang=de')).json()).template, 'standard');
    console.log('Rollback across import and reactivation OK');
  }
} finally {
  await close();
  await browser.close();
  await db.end();
}
