import { chromium, expect, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile, unlink, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import type { Draft } from '../src/lib/content.ts';
import { outputs, results, browserSearch, canonical } from './discovery.ts';
import { database, db } from '../src/lib/server/db.ts';

const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:\d+$/);
const root = resolve(process.env.TEST_SITE_BUILD ?? '../bergjohann-com-studio-test');
const bundle = join(root, '.svelte-kit/output/server/index.js');
const token = process.env.DELIVERY_KEY!;
async function website(mode: 'repository' | 'studio') {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of Object.keys(env))
    if (/^(STUDIO_|BETTER_AUTH_|SPATIAL_STUDIO_|DELIVERY_KEY|ORIGIN|HOST|PORT|BLOG_SOURCE)/.test(name))
      delete env[name];
  env.STORYBOOK_DISABLE_TELEMETRY = '1';
  if (mode === 'studio')
    Object.assign(env, {
      BLOG_SOURCE: 'studio',
      // Exercise the historical blog-only site contract and its cache and outage rules.
      SPATIAL_STUDIO_CONTRACT: 'blog-v1',
      SPATIAL_STUDIO_URL: process.env.ORIGIN,
      SPATIAL_STUDIO_READ_TOKEN: token
    });
  const proc = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      'preview',
      '--mode',
      'preview',
      '--host',
      '127.0.0.1',
      '--port',
      new URL(site).port,
      '--strictPort',
      // Read the same build on a separate port while the author's preview keeps running.
      '--bypass-lock'
    ],
    { cwd: root, env, stdio: 'inherit', windowsHide: true }
  );
  for (let i = 0; i < 320; i++) {
    if (proc.exitCode !== null) throw new Error('Website konnte nicht starten');
    if ((await fetch(site + '/api/site?lang=de').catch(() => null))?.ok) return proc;
    await delay(200);
  }
  await close(proc);
  throw new Error('Website nicht erreichbar');
}
async function close(child?: ChildProcess) {
  if (child && child.exitCode === null && child.signalCode === null) {
    const ended = once(child, 'exit');
    child.kill();
    await ended;
  }
}
async function read(path: string, status = 200, cache = true) {
  const res = await fetch(site + path);
  assert.equal(res.status, status, path + ' HTTP ' + res.status);
  if (cache) assert.match(res.headers.get('cache-control') ?? '', /no-store/, path);
  const text = await res.text();
  assert.ok(!text.includes(token) && !text.includes('SPATIAL_STUDIO_READ_TOKEN'));
  return text;
}
async function screenshot(page: Page, name: string) {
  await page.screenshot({ path: '.local/test/' + name + '.png', timeout: 12000 });
}
type Setup = {
  origin: string;
  email: string;
  password: string;
  draft: Draft;
  stop: () => Promise<void>;
  restart: () => Promise<void>;
};
export async function websiteWorkflow({ origin, email, password, draft, stop, restart }: Setup) {
  assert.match(database, /^studio_test_[a-f0-9]{12}$/);
  const built = (await stat(bundle)).mtimeMs;
  const suffix = randomBytes(4).toString('hex');
  const slugs = { de: 'blog/abendlicht-' + suffix, en: 'blog/evening-light-' + suffix };
  const titles = { de: 'Abendlicht & <Atelier> "West"', en: "Evening & <studio> 'West'" };
  const words = [
    { de: 'Abendprobe' + suffix, en: 'Eveningprobe' + suffix },
    { de: 'Morgenprobe' + suffix, en: 'Morningprobe' + suffix }
  ];
  const updated = { de: 'Morgenlicht im Atelier', en: 'Morning light in the studio' };
  const browser = await chromium.launch({
    args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
  });
  const reader = await browser.newContext({
    viewport: { width: 1800, height: 1000 },
    reducedMotion: 'reduce',
    locale: 'de-DE',
    colorScheme: 'light'
  });
  const view = await reader.newPage();
  const author = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const failures: string[] = [];
  for (const page of [author, view]) {
    page.setDefaultTimeout(30000);
    page.on('pageerror', (err) => failures.push(err.message));
    page.on('request', (req) => {
      if (
        req.url().includes(token) ||
        JSON.stringify(req.headers()).includes(token) ||
        req.url().includes('/api/v1/posts')
      )
        failures.push('Browser received delivery credentials or called Studio API');
    });
  }
  const parser = await reader.newPage();
  const button = (name: string) => author.getByRole('button', { name, exact: true });
  const field = (name: string) => author.getByLabel(name, { exact: true });
  const submit = async () => {
    const reply = author.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).search === '?/publish',
      { timeout: 90000 }
    );
    await button('Lokal veröffentlichen').click();
    assert.equal(await (await reply).finished(), null);
  };
  const publish = async () => {
    await submit();
    await expect(author.locator('.badge')).toHaveText('Veröffentlicht', { timeout: 15000 });
  };
  const save = async () => {
    await button('Speichern').click();
    await expect(author.locator('.feedback')).toHaveText('Alle Änderungen gespeichert');
  };
  async function upload(name: string, color: string) {
    const file = await sharp({ create: { width: 1200, height: 675, channels: 3, background: color } })
      .jpeg()
      .toBuffer();
    await field('Titelbild für beide Sprachen').check();
    await field('Titelbild hochladen').setInputFiles({ name, mimeType: 'image/jpeg', buffer: file });
    await expect(author.locator('.picture').first().locator('option:checked')).toHaveText(name);
    return await field('Titelbild auswählen').inputValue();
  }
  const overview = async () => JSON.parse(await read('/api/pages/blog?lang=de')).magazine.posts;
  const detail = async (lang: 'de' | 'en') =>
    JSON.parse(await read('/api/pages/' + slugs[lang] + '?lang=' + lang));
  const initialDate = '2026-12-29T10:00:00+01:00';
  const guids = new Map<string, string>();
  async function discover(stage: -1 | 0 | 1, asset: string) {
    for (const lang of ['de', 'en'] as const) {
      const href = '/' + lang + '/' + slugs[lang];
      const { entries, items } = await outputs(parser, site, lang);
      const entry = entries.find((e) => e.url === canonical + href);
      const item = items.find((i) => i.url === canonical + href);
      for (const [i, terms] of words.entries()) {
        const hits = await results(site, lang, terms[lang]);
        assert.deepEqual(
          hits.pages.map((h) => h.href),
          stage === i ? [href] : []
        );
        assert.equal((await results(site, lang, terms[lang === 'de' ? 'en' : 'de'])).pages.length, 0);
      }
      if (stage === -1) {
        assert.ok(!item && !entry);
        continue;
      }
      const article = (await detail(lang)).article;
      assert.equal(item?.title, (stage === 0 ? titles : updated)[lang]);
      assert.equal(item?.description, article.description);
      assert.equal(item?.guid, 'bergjohann.com:' + lang + ':' + article.id);
      if (guids.has(lang)) assert.equal(item!.guid, guids.get(lang));
      guids.set(lang, item!.guid!);
      assert.equal(item?.date, new Date(initialDate).toUTCString());
      assert.equal(item?.mime, 'image/jpeg');
      assert.equal(item?.src, origin + '/media/' + asset);
      assert.equal(item?.width, 1200);
      assert.equal(item?.height, 675);
      assert.equal(item?.alt, article.image.alt);
      assert.deepEqual(item?.tags, ['Software', 'atelier']);
      assert.equal(entry?.date, stage === 0 ? initialDate : article.updatedAt);
      if (stage === 1) assert.ok(Date.parse(entry!.date!) > Date.parse(initialDate));
    }
  }
  async function checkLive(expected: typeof titles, asset: string) {
    for (const lang of ['de', 'en'] as const) {
      const data = await detail(lang);
      assert.equal(data.article.title, expected[lang]);
      assert.equal(data.article.image.src, origin + '/media/' + asset);
      assert.deepEqual(data.slugs, slugs);
      assert.equal(data.relatedPosts[0].id, draft.id);
      assert.ok(data.sections.every((s: { reading: boolean }) => s.reading));
      await read('/' + lang + '/' + slugs[lang]);
    }
    await discover(expected === titles ? 0 : 1, asset);
    await view.reload();
    await expect(view.locator('h1')).toHaveText(expected.de);
    await expect(view.locator('.cover img')).toHaveAttribute('src', origin + '/media/' + asset);
    await expect
      .poll(() => view.locator('.cover img').evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
  }
  let server: ChildProcess | undefined;
  try {
    server = await website('repository');
    const repo = JSON.parse(await read('/api/pages/blog?lang=de', 200, false));
    assert.ok(repo.magazine.posts.length > 1);
    await view.goto(site + '/de/blog');
    await expect(view.locator('.summary h2')).toHaveCount(repo.magazine.posts.length);
    for (const lang of ['de', 'en'] as const) {
      const out = await outputs(parser, site, lang, false);
      assert.equal(out.items.length, Math.min(20, repo.magazine.posts.length));
      assert.ok(
        (await results(site, lang, 'Birka', false)).pages.some((h) => h.id === 'blog-birka-beta')
      );
    }
    await close(server);
    console.log('Repository mode without Studio OK.');
    await restart();
    server = await website('studio');
    const pid = server.pid;
    console.log('Website PID', pid, 'build', new Date(built).toISOString());
    await view.goto(site + '/de/blog');
    await expect(view.locator('.blog-panel')).toContainText('Noch keine Beiträge veröffentlicht');
    await view.goto(site + '/de');
    await expect(view.locator('.window.blog .row')).toHaveCount(0);
    await view.locator('.window.blog a.bar').first().click();
    await expect(view).toHaveURL(site + '/de/blog');
    assert.equal((await overview()).length, 0);
    const empty = await outputs(parser, site, 'de');
    assert.equal(empty.items.length, 0);
    assert.ok(!empty.entries.some((e) => e.url.includes('/blog/')));
    assert.ok(!(await results(site, 'de', 'Birka')).pages.some((p) => p.id.startsWith('blog-')));
    assert.equal(JSON.parse(await read('/api/pages?lang=de')).latestPosts.length, 0);
    await read('/de/' + draft.slugs.de + '?preview=1', 404);
    await read('/api/pages/' + draft.slugs.de + '?lang=de&preview=1', 404);
    const unaffected = await fetch(site + '/api/pages/software?lang=de');
    assert.match(unaffected.headers.get('cache-control') ?? '', /max-age=300/);
    await author.goto(origin + '/login');
    await field('E-Mail-Adresse').fill(email);
    await field('Passwort').fill(password);
    await button('Anmelden').click();
    await author.getByText(draft.title.de, { exact: true }).click();
    await author.waitForSelector('.ps-comparison.enhanced');
    await publish();
    await view.reload();
    await expect(view.locator('.summary h2')).toHaveText(draft.title.de);
    await view.locator('.summary h2 a').click();
    await expect(view.locator('h1')).toHaveText(draft.title.de);
    await expect(view.locator('#blog-links a[href*="page-sections"]')).toBeVisible();
    await expect(view.locator('#blog-heading .meta')).toContainText(/Min/);
    const slider = view.locator('.ps-comparison input');
    await slider.press('ArrowRight');
    await expect(slider).toHaveValue('51');
    const cover = view.locator('.cover img');
    const current = () => cover.evaluate((img: HTMLImageElement) => img.currentSrc);
    const day = await current();
    await view.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(current).not.toEqual(day);
    await screenshot(view, 'reference-dark');
    await view.emulateMedia({ colorScheme: 'light' });
    await view.locator('[data-header-language]:visible a[href*="/en"]').first().click();
    await expect(view).toHaveURL(site + '/en/' + draft.slugs.en);
    await expect(view.locator('h1')).toHaveText(draft.title.en);
    await view.goto(site + '/de');
    await expect(view.locator('.window.blog .row').first()).toHaveAttribute(
      'href',
      '/de/' + draft.slugs.de
    );
    await view.locator('.window.blog a.bar').first().click();
    await expect(view).toHaveURL(site + '/de/blog');
    console.log('Reference, cover variants, slider, DE/EN, monitor navigation OK.');
    await author.getByText('Alle Blogbeiträge').click();
    await button('Neuer Beitrag').click();
    await field('Beitragsdatum mit Zeitzone').fill(initialDate);
    await field('Tags').fill('software, atelier');
    await field('Projekt-IDs').fill('page-sections');
    for (const lang of ['de', 'en'] as const) {
      await button(lang.toUpperCase()).click();
      await field('Titel').fill(titles[lang]);
      await field('Slug').fill(slugs[lang].slice(5));
      await field('Beschreibung').fill(
        lang === 'de' ? 'Ein Blick ins Atelier.' : 'A look inside the studio.'
      );
      await field('Alt-Text des Titelbilds').fill(
        lang === 'de' ? 'Farbfläche im Atelier' : 'Colour in the studio'
      );
    }
    const first = await upload('abend.jpg', '#9d512d');
    await button('Section hinzufügen').click();
    await button('Rich Text').click();
    await field('Absatz 1').fill('The last few rays hit the workbench. ' + words[0].en);
    await button('DE').click();
    await field('Absatz 1').fill('Die letzten Strahlen treffen die Werkbank. ' + words[0].de);
    await button('Section hinzufügen').click();
    await button('Bild und Text').click();
    const portrait = await sharp({
      create: { width: 2544, height: 3392, channels: 3, background: '#59796e' }
    })
      .jpeg()
      .toBuffer();
    await field('Bild für beide Sprachen').check();
    await field('Bild hochladen').setInputFiles({
      name: 'hochformat.jpg',
      mimeType: 'image/jpeg',
      buffer: portrait
    });
    await expect(field('Bild auswählen').locator('option:checked')).toHaveText('hochformat.jpg', {
      timeout: 30000
    });
    await expect(field('Bild dunkel auswählen')).toHaveValue('');
    for (const lang of ['en', 'de'] as const) {
      await button(lang.toUpperCase()).click();
      await field('Überschrift').fill(lang === 'de' ? 'Farbprobe' : 'Colour sample');
      await field('Alt-Text').fill(lang === 'de' ? 'Grünes Hochformat' : 'Green portrait');
      await field('Absatz 1').fill(lang === 'de' ? 'Ein grüner Farbton.' : 'A shade of green.');
    }
    const inline = await field('Bild auswählen').inputValue();
    const inlineImage = view.locator('.ps-media-text img[alt="Grünes Hochformat"]');
    const verifyPortrait = async () => {
      await inlineImage.scrollIntoViewIfNeeded();
      await expect(inlineImage).toHaveAttribute('src', origin + '/media/' + inline);
      await expect
        .poll(() =>
          inlineImage.evaluate(
            (el: HTMLImageElement) =>
              el.naturalHeight > el.naturalWidth && el.getBoundingClientRect().width > 160
          )
        )
        .toBe(true);
    };
    await save();
    assert.equal((await overview()).length, 1);
    await discover(-1, first);
    await read('/de/' + slugs.de + '?preview=1', 404);
    assert.equal((await reader.request.get(origin + '/private/' + first)).status(), 401);
    assert.equal((await reader.request.get(origin + '/media/' + first)).status(), 404);
    await publish();
    await view.reload();
    await expect(view.locator('.summary h2')).toHaveText([titles.de, draft.title.de]);
    await view.getByRole('button', { name: 'atelier', exact: true }).click();
    await expect(view).toHaveURL(site + '/de/blog?tag=atelier');
    await expect(view.locator('.summary h2')).toHaveText([titles.de]);
    await screenshot(view, 'blog-filter');
    await view.goto(site + '/de');
    await expect(view.locator('#blog-cards')).toContainText(titles.de);
    const latest = await view.locator('.window.blog .row .name').allTextContents();
    assert.deepEqual(latest.slice(0, 2), [titles.de, draft.title.de]);
    await screenshot(view, 'home');
    await view.locator('.window.blog .row').first().click();
    await expect(view).toHaveURL(site + '/de/' + slugs.de);
    await expect(view.locator('#blog-heading')).toContainText('Die letzten Strahlen');
    await expect(view.locator('#blog-cards')).toContainText(draft.title.de);
    await view.locator('[data-header-language]:visible a[href*="/en"]').first().click();
    await expect(view).toHaveURL(site + '/en/' + slugs.en);
    await expect(view.locator('#blog-heading')).toContainText('The last few rays');
    await view.locator('[data-header-language]:visible a[href*="/de"]').first().click();
    await expect(view).toHaveURL(site + '/de/' + slugs.de);
    const link = await fetch(site + '/' + slugs.de, {
      redirect: 'manual',
      headers: { 'accept-language': 'en' }
    });
    assert.equal(link.status, 404); // No automatic neutral claim for a newly published slug.
    await button('Beitragsdaten').click();
    const permalink = await field('Permalink').inputValue();
    assert.ok(permalink.startsWith(site + '/go/'));
    for (const lang of ['en', 'de'] as const) {
      const response = await fetch(permalink + '?x=1&x=2', {
        method: 'HEAD',
        headers: { cookie: 'bergjohann-language=' + lang },
        redirect: 'manual'
      });
      assert.equal(response.status, 307);
      assert.equal(response.headers.get('location'), '/' + lang + '/' + slugs[lang] + '?x=1&x=2');
      assert.equal((await detail(lang)).sharePath, new URL(permalink).pathname);
    }
    await checkLive(titles, first);
    await screenshot(view, 'first-release');
    await verifyPortrait();
    await view.evaluate(() => window.scrollTo(0, 0));
    console.log('New post reached both languages, magazine, filters, recommendations and home.');
    await author.locator('.tree-row').first().click();
    for (const lang of ['en', 'de'] as const) {
      await button(lang.toUpperCase()).click();
      await field('Absatz 1').fill(
        words[1][lang] + ' ' + (lang === 'de' ? 'am Morgen' : 'in the morning')
      );
    }
    await button('Beitragsdaten').click();
    for (const lang of ['de', 'en'] as const) {
      await button(lang.toUpperCase()).click();
      await field('Titel').fill(updated[lang]);
    }
    const second = await upload('morgen.jpg', '#327582');
    assert.notEqual(first, second);
    await save();
    await checkLive(titles, first);
    assert.equal((await overview())[0].title, titles.de);
    const asset = (await db.query('SELECT storage_key FROM assets WHERE id=$1', [second])).rows[0];
    const path = join('.local', database, asset.storage_key);
    const bytes = await readFile(path);
    await unlink(path);
    await submit();
    await expect(author.getByRole('alert')).toContainText('Datei fehlt');
    await checkLive(titles, first);
    assert.equal((await fetch(origin + '/media/' + second)).status, 404);
    await writeFile(path, bytes);
    await publish();
    await checkLive(updated, second);
    await expect(field('Permalink')).toHaveValue(permalink);
    await screenshot(view, 'second-release');
    assert.equal((await fetch(origin + '/media/' + first)).status, 200);
    assert.equal((await overview())[0].title, updated.de);
    await view.goto(site + '/de/blog');
    await browserSearch(view, words[1].de, '/de/' + slugs.de);
    await expect(view.locator('h1')).toHaveText(updated.de);
    await stop();
    for (const p of ['/de/blog/feed.xml', '/en/blog/feed.xml', '/sitemap.xml']) await read(p, 503);
    assert.ok((await results(site, 'en', 'volcano')).models.length);
    assert.ok(
      (await results(site, 'de', 'Software')).pages.some(
        (p) => p.id === 'projects' && p.href === '/de/software'
      )
    );
    assert.ok(!(await results(site, 'de', 'Birka')).pages.some((p) => p.id.startsWith('blog-')));
    assert.equal((await results(site, 'de', words[1].de)).pages.length, 0);
    assert.equal((await view.goto(site + '/de/blog'))?.status(), 503);
    await read('/de/blog', 503);
    await read('/de/' + slugs.de, 503);
    await read('/api/pages/blog?lang=en', 503);
    assert.equal(JSON.parse(await read('/api/pages?lang=de')).latestPosts.length, 0);
    await read('/de');
    assert.equal((await view.goto(site + '/de'))?.status(), 200);
    await expect(view.locator('.window.blog .row')).toHaveCount(0);
    await view.goto(site + '/de/' + slugs.de);
    await restart();
    await checkLive(updated, second);
    await view.setViewportSize({ width: 390, height: 844 });
    await view.reload();
    await expect(view.locator('h1')).toHaveText(updated.de);
    await verifyPortrait();
    await screenshot(view, 'mobile-article');
    console.log('Uploaded portrait in MediaText visible on desktop and mobile.');
    await (await import('./migration.ts')).populate();
    for (const lang of ['de', 'en'] as const) {
      const large = await outputs(parser, site, lang);
      const posts = JSON.parse(await read('/api/pages/blog?lang=' + lang)).magazine.posts as {
        id: string;
      }[];
      assert.equal(posts.length, 23);
      assert.deepEqual(
        large.items.map((i) => i.guid),
        posts.slice(0, 20).map((p) => 'bergjohann.com:' + lang + ':' + p.id)
      );
      assert.equal(large.entries.length, empty.entries.length + 46);
      assert.equal(
        (await results(site, lang, 'WebSockets')).pages.filter((h) => h.id.startsWith('blog-')).length,
        22
      );
    }
    console.log(
      'XML, dates, GUIDs, escaped titles, body search, no fallback, 23 articles / 20 feed items OK.'
    );
    assert.equal(server.pid, pid);
    assert.equal(server.exitCode, null);
    assert.equal((await stat(bundle)).mtimeMs, built);
    assert.ok(!(await view.content()).includes(token));
    assert.deepEqual(failures, []);
    console.log(
      'Draft isolation, failed release, image replacement and recovery OK. Same website PID',
      pid
    );
  } catch (e) {
    await screenshot(view, 'website-failure').catch(() => {});
    await screenshot(author, 'author-failure').catch(() => {});
    console.log('Browser errors', failures);
    throw e;
  } finally {
    await browser.close();
    await close(server);
  }
}
