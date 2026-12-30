import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { owner } from './browser-owner.ts';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, prepare, activate, rollback } from '../src/lib/server/publication.ts';
import type { Fields } from '../src/lib/content.ts';
import { change } from '../src/lib/server/records.ts';
import { reindex } from '../src/lib/server/publication.ts';
import { mkdir } from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 120000
});
const { page, close } = await owner(browser);
const shots = process.env.TEST_SHOTS;
async function shot(name: string) {
  if (!shots) return;
  assert.ok(isAbsolute(shots));
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: join(shots, name + '.png') });
}
const e = expect.configure({ timeout: 40000 });
page.setDefaultTimeout(50000);
page.on('pageerror', (err) => console.log('client', err.message));
const button = (name: string) => page.getByRole('button', { name, exact: true });
const read = async (key: string) =>
  (await db.query('select * from content_items where source_key=$1', [key])).rows[0];
const strip = (x: Fields) => JSON.parse(JSON.stringify(x, (k, v) => (k === '_key' ? undefined : v)));
const initial = await transaction(state);
const content = async (id: string, l: string) => {
  const o = (
    await db.query(
      'select payload from release_outputs join activations using(release_id) join active_release using(generation) where document_id=$1 and locale=$2',
      [id, l]
    )
  ).rows[0].payload;
  const r = await fetch(site + '/api/pages/' + o.slug + '?lang=' + l);
  assert.ok(r.ok, 'website ' + r.status);
  return r.json();
};

const edit = async (key: string, fn: (d: Fields) => void) => {
  const x = await read(key);
  fn(x.draft);
  return transaction(async (c) => {
    const next = await change(c, x, x.draft);
    await reindex(c, next);
    return next;
  });
};
const publish = async (...docs: Fields[]) =>
  transaction(async (c) => {
    const id = await prepare(
      c,
      docs.map((x) => ({ id: x.id, version: x.version }))
    );
    await activate(c, id);
    return id;
  });
const back = async (id = initial.release_id) =>
  transaction(async (c) => rollback(c, id, (await state(c)).generation));
import { example, errorFor } from '../src/lib/website.ts';
const editGroup = (key: string, fn: (x: Fields) => void) => edit('website-' + key, fn);
const url = (l = 'de') => site + '/' + l + '/blog';
const html = async (l = 'de') => {
  const r = await fetch(url(l));
  assert.ok(r.ok, 'website ' + r.status);
  return r.text();
};
const tags = (raw: string) => raw.match(/<title>[^<]+<\/title>/)?.[0];
const rss = async (l: string) => {
  const r = await fetch(url(l) + '/feed.xml');
  assert.equal(r.status, 200);
  return r.text();
};
const feeds = async () => Promise.all(['de', 'en'].map(rss));
const sitemap = async () => (await fetch(site + '/sitemap.xml')).text();
const field = (key: string, l = 'DE') =>
  page.locator('[data-text="' + key + '"]').getByLabel(l, { exact: true });
const go = (group: string) => page.goto('/website?group=' + group);
const save = async () => {
  await button('Speichern').click();
  await e(page.locator('[role=status]')).toHaveText(/Entwurf gespeichert/);
};
const draft = async (g: string, key: string, v: string) => {
  await go(g);
  await field(key).fill(v);
  await save();
  return read('website-' + g);
};
try {
  const before = await html(),
    en = await html('en'),
    oldFeeds = await feeds(),
    map = await sitemap();
  const footer = 'Studio · Footer',
    template = '[{title}] Test',
    search = 'Studio-Suchhinweis',
    feed = 'Studio / Nachrichten';
  const steps = (await read('website-components')).draft.values['components.assembly.value'];
  assert.match(example(steps.de), /2.*5/);
  assert.ok(
    errorFor('', ''.split('')) && errorFor('{step}{step}', ['step']) && errorFor('{x}', ['step'])
  );
  assert.equal(errorFor('{total} / {step}', ['step', 'total']), '');
  await go('brand');
  await e(field('brand.name')).toBeVisible();
  await e
    .poll(() =>
      page
        .locator('.logo img')
        .evaluateAll(
          (nodes) => nodes.length === 4 && nodes.every((x) => (x as HTMLImageElement).naturalWidth > 0)
        )
    )
    .toBe(true);
  await shot('05-Website');
  await go('components');
  await page.getByLabel('Website-Texte suchen').fill('assembly.value');
  await e(page.getByText(example(steps.de), { exact: true })).toBeVisible();
  await field('components.assembly.value', 'EN').fill('');
  await page.getByLabel('Textfilter').selectOption('missing');
  await e(page.getByText('Übersetzung fehlt', { exact: true })).toBeVisible();
  await field('components.assembly.value', 'EN').fill(steps.en);
  const invalid = await draft('seo', 'seo.template', '{title} {title}');
  await assert.rejects(publish(invalid), /doppelt/);
  const seo = await draft('seo', 'seo.template', template);
  await draft('footer', 'footer.tagline', footer);
  await button('Vorschau').click();
  await e(page.frameLocator('iframe').getByText(footer, { exact: true })).toBeAttached({
    timeout: 80000
  });
  await button('Schließen').click();
  assert.ok(!(await html()).includes(footer));
  await button('Zur Freigabe prüfen').click();
  await button('Prüfen').click();
  await button('Jetzt aktivieren').click();
  await e(page.locator('dialog[open]')).toHaveCount(0);
  assert.ok((await html()).includes(footer));
  assert.equal(tags(await html()), tags(before));
  assert.deepEqual(await feeds(), oldFeeds);
  assert.equal(await sitemap(), map);
  console.log('Invalid template, missing translation, display sample, preview, isolated release');
  const brand = await editGroup('brand', (d) => {
    d.images.logoDark.src = { de: d.images.logoLight.src, en: d.images.logoDark.src };
  });
  const hint = await editGroup('search', (d) => {
    d.values['search.hint'].de = search;
    d.values['feed.title'].de = feed;
    d.values['blog.many'].de = 'Beiträge · ' + 'lang '.repeat(30);
    d.values[Object.keys(d.values).find((k) => k.startsWith('tags.'))!].de = 'Studio Tag';
  });
  const ship = await edit('ships', (d) => {
    d.seoTitle = { de: 'Fest', en: 'Fixed' };
  });
  await publish(brand, seo, hint, ship);
  await go('brand');
  await e(field('brand.name')).toBeVisible();
  const de = await html();
  assert.ok(tags(de)?.includes('] Test'));
  assert.equal(tags(await html('en')), tags(en));
  const get = async (l: string) => (await (await fetch(site + '/api/site?lang=' + l)).json()).messages;
  const messages = await get('de');
  assert.equal(messages.search.hint, search);
  assert.notEqual((await get('en')).search.hint, search);
  assert.equal(messages.brand.logoDark, messages.brand.logoLight);
  assert.notEqual((await get('en')).brand.logoDark, messages.brand.logoLight);
  assert.equal((await content(ship.id, 'de')).seoTitle, 'Fest');
  const out = await feeds();
  assert.ok(out[0].includes(feed));
  assert.equal(out[1], oldFeeds[1]);
  assert.deepEqual(out[0].match(/<guid[^>]*>[^<]+/g), oldFeeds[0].match(/<guid[^>]*>[^<]+/g));
  await page.goto(url(), { waitUntil: 'domcontentloaded' });
  await e(page.locator('.footer-tagline').first()).toHaveText(footer);
  await e(page.locator('body')).toContainText('© ' + new Date().getFullYear());
  await e(page.locator('.logo-dark').first()).toHaveAttribute('src', messages.brand.logoDark);
  await e(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /\] Test$/);
  await back();
  assert.equal(tags(await html()), tags(before));
  assert.deepEqual(await feeds(), oldFeeds);
  assert.ok(!(await html()).includes(footer));
  console.log(
    'Joint release, language-specific brand, SEO, exception, feeds, DOM and rollback verified'
  );
} catch (error) {
  await shot('Probe-Fehler');
  console.log((await page.locator('[role=alert]').allTextContents()).join(' ').slice(0, 250));
  throw error;
} finally {
  await close();
  await browser.close();
  await db.end();
}
