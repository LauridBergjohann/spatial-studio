// End-to-end contract for an isolated, restored, actually running site with the pilot imported.
import assert from 'node:assert/strict';
import { join, isAbsolute } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { chromium, expect, type Page } from '@playwright/test';
import { owner } from './browser-owner.ts';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, rollback, reindex } from '../src/lib/server/publication.ts';
import { create, loadDocument, save } from '../src/lib/server/editorial.ts';
import { trans, locales, type Fields, type Locale, type Draft } from '../src/lib/content.ts';
import { href } from '../src/lib/routes.ts';
import { outputs, canonical } from './discovery.ts';

const origin = process.env.ORIGIN!,
  site = process.env.WEBSITE_ORIGIN!,
  shots = process.env.TEST_SHOTS;
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
assert.match(site, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(!site.endsWith(':5183'));
if (shots) {
  assert.ok(isAbsolute(shots));
  await mkdir(shots, { recursive: true });
}
const initial = await transaction(state);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 120000
});
const editor = await owner(browser);
const { page, context } = editor;
const read = await browser.newPage({
  locale: 'de-DE',
  reducedMotion: 'reduce',
  viewport: { width: 1480, height: 940 }
});
const parser = await browser.newPage();
for (const p of [page, read]) p.setDefaultTimeout(45000);
const expectUI = expect.configure({ timeout: 25000 });
const shot = async (p: Page, n: string) => {
  if (!shots) return;
  await p.bringToFront();
  for (const f of p.frames()) await f.waitForLoadState('load', { timeout: 60000 });
  // Wait on the outer document only. The proof sandbox deliberately cannot run frame scripts.
  await p.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  await p.screenshot({ path: join(shots, n + '.png'), timeout: 45000 });
};
const req = async (path: string, status = 200, headers: Record<string, string> = {}) => {
  const started = performance.now();
  const r = await fetch(site + path, { headers, redirect: 'manual' });
  if (r.status !== status || performance.now() - started > 2000)
    console.log('HTTP', path, r.status, Math.ceil(performance.now() - started), 'ms');
  assert.equal(r.status, status, path + ' HTTP ' + r.status);
  return r;
};
const info = async (id: string) => (await context.request.get('/structure?id=' + id)).json();
const list = async () => (await context.request.get('/structure')).json();
const pick = (x: Fields) => ({ id: x.id, version: x.version });
const api = async (action: string, args: Fields = {}, negative = false) => {
  const response = await context.request.post('/structure', {
    headers: { origin },
    data: { action, ...args },
    timeout: 60000
  });
  const x = await response.json();
  if (negative) {
    assert.ok([400, 409].includes(response.status()));
    return x.message;
  }
  assert.ok(response.ok(), action + ' ' + x.message);
  return x;
};
const draft = async (x: Fields) => {
  const a = await info(x.id);
  return { id: x.id, version: a.version, draft: a.draft };
};
const update = async (x: Fields, change: (d: Fields) => void, options: Fields = {}) => {
  const d = await draft(x);
  change(d.draft);
  return api('save', { ...d, ...options });
};
const publish = async (...selection: Fields[]) => {
  const { release } = await api('prepare', { selection });
  await api('activate', { release });
  return release;
};
const back = async (release: string) =>
  api('rollback', { release, generation: (await list()).generation });
const write = async (d: Draft, v: number) => {
  const form = new FormData();
  form.set('draft', JSON.stringify(d));
  form.set('version', String(v));
  return save(d.id, form, false);
};
const choose = (name: string) => page.getByRole('button', { name, exact: true });
const content = async (l: Locale, p: string) => (await req('/api/pages/' + p + '?lang=' + l)).json();
const row = async (id: string) => (await list()).rows.find((x: Fields) => x.id === id);
const saved = async () => {
  await choose('Speichern').click();
  await expectUI(choose('Speichern')).toBeDisabled();
  await expectUI(page.locator('.desk [role=status]')).toHaveText('Entwurf gespeichert', {
    timeout: 30000
  });
};
const postLink = (id: string) => ({
  type: 'internal',
  targetId: id,
  query: [
    ['a', '1'],
    ['a', '2']
  ],
  anchor: 'intro'
});
const source = (x: string) => ({
  type: 'richText',
  id: 'intro',
  title: trans('Einstieg', 'Introduction'),
  headline: trans('Einstieg', 'Introduction'),
  blocks: [{ type: 'paragraph', text: trans(x, x) }]
});
const newPage = async (parent: string, title: Fields) => {
  const x = await api('create', { parent });
  return update(x, (d) => {
    d.title = title;
    d.description = title;
    d.sections = [source('Wind')];
  });
};
const initialMenu = (await list()).rows.find((x: Fields) => x.area === 'main');
const pilot = (await list()).rows.find((x: Fields) => x.kind === 'catalog' && x.template === 'standard');
const root = pilot.parent;
const destination = (await list()).rows.find(
  (x: Fields) => x.template === 'existing' && x.path.de === 'werkstatt'
);
const query = '?a=1&a=2',
  suffix = query + '#intro';
const initialRelease = (await db.query('SELECT release_id FROM activations WHERE generation=1')).rows[0]
  .release_id;
const refs = async (id: string) =>
  (await info(id)).incoming.map((r: Fields) => JSON.stringify(r)).sort();
const title = trans('Segelboote', 'Sailboats');
const changed = trans('Kleine Segelboote', 'Small sailboats');
try {
  const before = {
    de: await outputs(parser, site, 'de'),
    en: await outputs(parser, site, 'en')
  };
  const enBase = await content('en', pilot.path.en);
  const base = await content('de', pilot.path.de);
  assert.equal(base.sections[0].id, pilot.anchors[0]);
  await back(initialRelease);
  for (const l of locales) {
    const pre = await content(l, pilot.path[l]);
    assert.equal(pre.id, pilot.source_key);
    assert.deepEqual(pre.sections, (l === 'de' ? base : enBase).sections);
  }
  await back(initial.release_id);
  console.log('1 pilot and pre-adoption release');
  await page.goto('/seiten?id=' + pilot.id);
  await expectUI(page.locator('.inspector [data-field=title] input')).toHaveValue(pilot.title.de);
  await page.locator('.nodes [aria-current]').scrollIntoViewIfNeeded();
  await shot(page, '01-Baum');
  await choose('Unterseite anlegen').click();
  const field = (k: string) => page.locator('.inspector [data-field=' + k + '] :is(input,textarea)');
  await expectUI(field('title')).toHaveValue('');
  const insert = async (name: string) => {
    await choose('Section hinzufügen').click();
    await page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
  };
  await insert('Rich Text');
  page.once('dialog', (d) => d.accept('intro'));
  await choose('Anker ändern').click();
  await insert('Bild');
  await page.getByLabel('Bild für beide Sprachen', { exact: true }).check();
  const file = Buffer.from(
    await (
      await import('sharp')
    )
      .default(
        Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="516">
        <defs><linearGradient id="sky" x2="0" y2="1">
          <stop stop-color="#75c5da"/><stop offset="1" stop-color="#fff5da"/>
        </linearGradient></defs>
        <rect width="1200" height="516" fill="url(#sky)"/>
        <circle cx="850" cy="142" r="63" fill="#ffefb8"/>
        <path fill="#007f89" d="M0 335 Q400 310 800 340 T1200 316 V516 H0Z"/>
        <path fill="#fffdf3" d="M463 68L323 297H463Z M473 115V297H586Z"/>
        <path fill="#184059" d="M296 306H611L570 350H330Z"/>
        <path fill="#0997a1" d="M0 368 Q290 344 650 398 T1200 358V516H0Z"/>
        <path fill="#156884" d="M0 455 Q410 410 800 450 T1200 427V516H0Z"/>
      </svg>`)
      )
      .jpeg()
      .toBuffer()
  );
  await page
    .getByLabel('Bild hochladen', { exact: true })
    .setInputFiles({ name: 'sky.jpg', mimeType: 'image/jpeg', buffer: file });
  await expectUI(page.locator('.choice img').first()).toBeVisible();
  for (const l of locales) {
    await choose(l.toUpperCase()).click();
    await field('title').fill(title[l]);
    await field('description').fill(title[l] + ' · Test');
    const segment = page.getByLabel(/Segment ·/);
    await expectUI(segment).toHaveValue(title[l].toLowerCase());
    if (l === 'en') await segment.fill('sailing-boats');
    await page
      .getByLabel(/Absatz 1/)
      .first()
      .fill(l === 'de' ? 'Der erste Törn beginnt hier.' : 'The first voyage starts here.');
    await page
      .locator('[data-field=alt] input')
      .last()
      .fill(l === 'de' ? 'Himmel' : 'Sky');
  }
  await choose('DE').click();
  await saved();
  const id = new URL(page.url()).searchParams.get('id')!;
  const sea = await row(id),
    original = sea.path;
  const child = await newPage(id, trans('Jollen', 'Dinghies')),
    sub = (await row(child.id)).path;
  const mediaId = (await info(id)).assets[0].id;
  assert.equal((await fetch(origin + '/media/' + mediaId)).status, 404);
  await choose('Vorschau').click();
  await expectUI(
    page.frameLocator('iframe').getByText('Der erste Törn beginnt hier.', { exact: true })
  ).toBeVisible({ timeout: 45000 });
  await expect
    .poll(
      () =>
        page
          .frameLocator('iframe')
          .locator('img[src*="/private/"]')
          .first()
          .evaluate((el: HTMLImageElement) => el.naturalWidth),
      { timeout: 30000 }
    )
    .toBeGreaterThan(0);
  await shot(page, '02-Vorschau');
  await page.getByLabel('Vorschausprache').selectOption('en');
  await expectUI(
    page.frameLocator('iframe').getByText('The first voyage starts here.', { exact: true })
  ).toBeVisible();
  await shot(page, '02-Vorschau-en');
  await req(href('de', original.de), 404);
  await choose('Schließen').click();
  console.log('2 private SSR, media and unpublished descendant');
  const key = await create(),
    article = await loadDocument(key),
    post = article.document.draft;
  post.title = trans('Unterwegs mit Wind', 'Travelling with the wind');
  post.description = trans('Ein Logbuch', 'A logbook');
  post.image = { src: '/private/' + mediaId, alt: trans('Himmel', 'Sky') };
  post.tags = ['software'];
  post.sections = [source('Logbuch')];
  const initialText = structuredClone(post.sections);
  const custom = trans('Zum Einstieg', 'Start here');
  const links = (l: Locale) => [
    { type: 'text', text: l === 'de' ? 'Über ' : 'About ' },
    { type: 'link', text: title[l], labelMode: 'auto', href: postLink(id) },
    { type: 'strong', text: ' / ' },
    { type: 'link', text: custom[l], href: postLink(id) }
  ];
  post.sections[0].blocks[0].text = { de: links('de'), en: links('en') };
  const result = await write(post, 1);
  const blog = { id: article.identity, version: result.version };
  const slugs = result.draft.slugs;
  const checked = async (l: Locale, target: string, text: string, anchor = 'intro') => {
    const p = await content(l, slugs[l]);
    const items = p.sections[0].blocks[0].text;
    assert.equal(items[1].text, text);
    assert.equal(items[3].text, custom[l]);
    assert.equal(items[1].href, href(l, target) + query + '#' + anchor);
    assert.equal(items[1].href, items[3].href);
    assert.equal(p.title, post.title[l]);
  };
  await page.goto('/editor/' + key + '?section=intro&locale=de');
  const edit = page.getByRole('button', { name: /automatisch/ }).first();
  await edit.click();
  await expectUI(page.locator('dialog[open] strong')).toContainText(title.de);
  await page.getByLabel('Ziele suchen').fill(title.en);
  await shot(page, '03-Linkdialog');
  await page.keyboard.press('Escape');
  await expectUI(edit).toBeFocused();
  await page.goto('/navigation');
  await choose('+ Menüeintrag').click();
  const open = page.getByRole('button', { name: /Ziel und Beschriftung/ }).last();
  await open.click();
  await page.getByLabel('Ziele suchen').fill(title.de);
  await page.locator('.hits button').filter({ hasText: title.de }).first().press('Enter');
  await page
    .locator('dialog[open]')
    .getByRole('combobox', { name: /Beschriftung/ })
    .selectOption({ label: 'Eigener Text' });
  await page.getByLabel('Linktext').fill('Segeln');
  await choose('Link übernehmen').click();
  await saved();
  const menu = await update(initialMenu, (d) => {
    d.items.at(-1).label.en = 'Sail';
  });
  await page.reload();
  await expectUI(page.locator('article')).toContainText('Segeln');
  await page.locator('article details').last().locator('summary').click();
  await page.locator('article details').last().scrollIntoViewIfNeeded();
  await shot(page, '04-Navigation');
  const release1 = await publish(pick(sea), child, blog, menu);
  await page.goto('/seiten?id=' + id);
  const copy = page.getByRole('button', { name: /Link kopieren/ });
  await page.bringToFront();
  await copy.click();
  const shared = await page.evaluate(() => navigator.clipboard.readText());
  const go = '/go/' + (await row(id)).share;
  assert.equal(shared, site + go);
  assert.equal((await fetch(origin + '/media/' + mediaId)).status, 200);
  for (const l of locales) {
    await checked(l, original[l], title[l]);
    await read.goto(site + href(l, slugs[l]), { waitUntil: 'domcontentloaded' });
    const direct = read.locator('a').filter({ hasText: custom[l] }).first();
    await expectUI(direct).toHaveAttribute('href', href(l, original[l]) + suffix);
    await direct.click();
    await expectUI(read).toHaveURL(site + href(l, original[l]) + suffix, { timeout: 30000 });
    await expectUI(read.locator('#intro')).toBeInViewport({ timeout: 30000 });
    const image = read.locator('img[src*="/media/' + mediaId + '"]').first();
    await expectUI(image).toBeVisible();
    await image.evaluate((el: HTMLImageElement) => el.decode());
    await read.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await shot(read, '05-Website-' + l);
    await read.goBack();
    await expectUI(read).toHaveURL(site + href(l, slugs[l]));
  }
  const posts = await refs(id);
  assert.ok(posts.filter((s: string) => s.includes(blog.id) && s.includes('Aktiv')).length === 4);
  console.log('3 joint release, two distinct occurrences per language, direct links, Back, clipboard');
  const blog2 = structuredClone(result.draft);
  blog2.title = trans('Unfertig', 'Not ready');
  const hidden = await write(blog2, blog.version);
  const changedPage = await update(sea, (d) => {
    d.title = changed;
    d.sections[0].id = 'start';
    d.sections[0].aliases.push('intro');
  });
  await publish(changedPage);
  for (const l of locales) {
    await checked(l, original[l], changed[l], 'start');
    const p = await content(l, original[l]);
    assert.equal(p.shell.navigation.at(-1).label, l === 'de' ? 'Segeln' : 'Sail');
    assert.equal(p.title, changed[l]);
    await read.goto(site + href(l, original[l]) + '#intro');
    await expectUI(read.locator('#intro')).toHaveCount(1);
    await expectUI(read.locator('#start')).toBeInViewport({ timeout: 25000 });
  }
  console.log('4 label refresh, alias in DOM and private source edit');
  const kept = await update(sea, (d) => (d.position.parentId = root));
  await publish(kept);
  for (const l of locales) {
    assert.equal(
      (await content(l, original[l])).breadcrumbs.at(-2).href,
      href(l, (await row(root)).path[l])
    );
    assert.equal((await content(l, sub[l])).breadcrumbs.at(-2).label, changed[l]);
  }
  const reordered = await update(initialMenu, (d) => d.items.unshift(d.items.pop()));
  await publish(reordered);
  assert.equal((await row(id)).parent, root);
  console.log('5 kept paths and independent menu move');
  const moved = await update(sea, (d) => (d.position.parentId = destination.id), { recalculate: true });
  const latest = await row(id),
    now = latest.path,
    subAfter = (await row(child.id)).path;
  await page.goto('/seiten?id=' + id);
  await choose('Zur Freigabe prüfen').click();
  await choose('Prüfen').click();
  await expectUI(page.locator('dialog .path')).toHaveCount(4, { timeout: 30000 });
  await shot(page, '06-Umzug');
  await choose('Jetzt aktivieren').click();
  await expectUI(page.locator('dialog[open]')).toHaveCount(0, { timeout: 45000 });
  const release2 = (await transaction(state)).release_id;
  const redirect = async (path: string, after: string, headers: Record<string, string>) => {
    const r = await req(path + query, 307, headers);
    assert.equal(r.headers.get('location'), after + query);
    assert.match(r.headers.get('cache-control')!, /private.*no-store/);
    assert.match(r.headers.get('vary')!, /Cookie/i);
    assert.match(r.headers.get('vary')!, /Accept-Language/i);
    await req(after + query);
  };
  for (const l of locales) {
    const path = href(l, now[l]);
    await checked(l, now[l], changed[l], 'start');
    assert.equal((await content(l, now[l])).breadcrumbs.at(-2).href, href(l, destination.path[l]));
    await redirect(href(l, original[l]), path, { 'accept-language': l === 'de' ? 'en' : 'de' });
    await redirect(href(l, sub[l]), href(l, subAfter[l]), {});
    await redirect(go, path, {
      cookie: 'bergjohann-language=' + l,
      'accept-language': l === 'de' ? 'en' : 'de'
    });
    await redirect(go, path, { 'accept-language': l });
    await read.goto(site + href(l, original[l]) + suffix);
    await expectUI(read).toHaveURL(site + path + suffix);
    await expectUI(read.locator('#start')).toBeInViewport({ timeout: 20000 });
  }
  await redirect(go, href('en', now.en), {});
  await redirect('/' + pilot.path.de, href('en', pilot.path.en), {});
  await read.setViewportSize({ width: 390, height: 844 });
  await read.goto(site + href('de', now.de));
  const trigger = read.locator('.ps-navigation summary:visible').first();
  await trigger.click();
  await expectUI(
    read.locator('.ps-navigation').getByText('Segeln', { exact: true }).first()
  ).toBeVisible();
  await shot(read, '07-Mobil');
  console.log('6 subtree, one hop, cookie and preference, aliases, mobile');
  const unlisted = await update(initialMenu, (d) => d.items.shift());
  await publish(unlisted);
  const liveNew = (await transaction(state)).release_id;
  for (const l of locales) {
    const current = await content(l, now[l]);
    assert.ok(!current.shell.navigation.some((e: Fields) => e.href === href(l, now[l])));
    const search = await (
      await req('/api/search?lang=' + l + '&q=' + encodeURIComponent(changed[l]))
    ).json();
    assert.equal(search.pages.filter((x: Fields) => x.href === href(l, now[l])).length, 1);
    const map = await outputs(parser, site, l);
    assert.equal(map.entries.filter((e) => e.url === canonical + href(l, now[l])).length, 1);
    assert.equal(map.items[0].title, post.title[l]);
  }
  const take = { ...moved, remove: true };
  const blocked = await api('prepare', { selection: [take] }, true);
  assert.match(blocked, /parent/);
  assert.match(blocked, /link/);
  const revised = structuredClone(result.draft);
  revised.sections = initialText;
  const clean = await write(revised, hidden.version);
  await publish(take, { ...child, remove: true }, { id: blog.id, version: clean.version });
  for (const path of [
    go,
    ...locales.flatMap((l) => [href(l, original[l]), href(l, now[l]), href(l, subAfter[l])])
  ])
    await req(path, 404);
  const a = await api('archive', child),
    b = await api('archive', moved);
  const restored = await api('restore', b),
    again = await api('restore', a);
  assert.equal(restored.id, id);
  await req(go, 404);
  await publish(restored, again);
  assert.equal((await row(id)).share, go.slice(4));
  await redirect(go, href('en', now.en), {});
  console.log('7 unlisted but visible, blocked withdrawal, joint removal, archive, restoration');
  const urls = await refs(id);
  await back(release1);
  for (const l of locales) await checked(l, original[l], title[l]);
  await back(initialRelease);
  for (const l of locales) {
    const { items } = await outputs(parser, site, l);
    assert.deepEqual(items, before[l].items);
    for (const entry of items) {
      assert.equal(new URL(entry.src!).origin, origin);
      assert.equal((await fetch(entry.src!)).status, 200);
    }
  }
  await req(go, 404);
  await back(release2);
  for (const l of locales) await checked(l, now[l], changed[l], 'start');
  await back(liveNew);
  const refsBefore = await refs(id);
  for (let i = 0; i < 2; i++) {
    await transaction((c) => reindex(c));
    assert.deepEqual(await refs(id), refsBefore);
  }
  assert.ok(urls.length);
  assert.ok((await fetch(origin + '/media/' + mediaId)).ok);
  assert.equal((await loadDocument(key)).document.version, clean.version);
  console.log('8 original and newer activations, both feeds, media and two reindexes');
} catch (e) {
  await shot(page, 'failure-editor').catch(() => {});
  await shot(read, 'failure-website').catch(() => {});
  console.log(
    'Editor alerts',
    await page
      .locator('[role=alert]')
      .allTextContents()
      .catch(() => [])
  );
  throw e;
} finally {
  await editor.close();
  await browser.close();
  const current = await transaction(state);
  if (current.release_id !== initial.release_id)
    await transaction((c) => rollback(c, initial.release_id, current.generation));
  await db.end();
}
