import assert from 'node:assert/strict';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, expect, type Page } from '@playwright/test';
import sharp from 'sharp';
import { checkConfig, db, reader, transaction, mediaDirectory } from '../src/lib/server/db.ts';
import { prepareImage, persistImage, storeImage } from '../src/lib/server/media.ts';
import { metadata, type Listing, type Detail } from '../src/lib/library.ts';
import { browse, commandFor, detail, ingest } from '../src/lib/server/library.ts';
import { activate, prepare, reindex, rollback, state } from '../src/lib/server/publication.ts';
import { create, save, loadDocument } from '../src/lib/server/editorial.ts';
import { privateUrl, trans, type Draft } from '../src/lib/content.ts';
import { provision } from '../scripts/provision.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'test');
checkConfig();
const run = (script: string) =>
  execFileSync(process.execPath, ['scripts/' + script + '.ts'], { stdio: 'inherit' });
const origin = process.env.ORIGIN!,
  owner = 'media@example.invalid',
  password = randomBytes(32).toString('hex');
const status = async (file: string, code = 404) => {
  const r = await fetch(origin + '/media/' + file);
  assert.equal(r.status, code);
  if (code === 200) assert.match(r.headers.get('cache-control') ?? '', /no-store/);
};
let server: ChildProcess | undefined;
async function stop() {
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
}
async function start() {
  await stop();
  server = spawn(process.execPath, ['scripts/serve.ts'], { stdio: 'inherit', windowsHide: true });
  for (let n = 0; n < 240; n++) {
    if ((await fetch(origin + '/login').catch(() => undefined))?.ok) return;
    await delay(400);
  }
  throw Error('Serverstart');
}
const palettes = [
  ['#172a51', '#ad6478', '#ffce92', '#62547b', '#1c3249'],
  ['#12667c', '#78c5c6', '#ffe8ab', '#379495', '#0f5160'],
  ['#d3b18d', '#f3d9ae', '#fff4da', '#ce805d', '#884338'],
  ['#123450', '#96b0c1', '#effaff', '#466d85', '#19354b'],
  ['#183c47', '#acd5ac', '#fee7b5', '#438381', '#16464d'],
  ['#675798', '#daa8cc', '#fff6c1', '#8a78ad', '#463875']
];
async function art(i: number) {
  const [a, b, s, c, d] = palettes[i % palettes.length];
  const x = 126 + ((i * 101) % 412);
  const svg = `<svg width="720" height="450" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
 <rect width="720" height="450" fill="url(#sky)"/><circle cx="${x}" cy="${104 + ((i * 11) % 93)}" r="${46 + ((i * 9) % 35)}" fill="${s}"/>
 <path fill="${c}" d="M0 290 L${x / 2} 138 L${x} 293 L${x + 143} 175 L702 264 L720 245 V450 H0Z"/>
 <path fill="${d}" d="M0 290 Q130 ${150 + ((i * 27) % 215)} 355 304 T720 226 V450 H0Z"/>
 <path fill="${b}" d="M0 325 H720 V450 H0Z"/>
 <path fill="${s}" opacity=".72" d="M${x - 50} 327h100l-65 8 44 6 -54 6 71 8 -88 6 64 6 -80 1 36-9 -32-10 41-9Z"/>
 <path fill="${d}" d="M0 330Q${x / 2} 393 ${x} 416 L720 355V450H0Z"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
async function populate() {
  const images = await Promise.all(Array.from({ length: 18 }, (_, i) => art(i)));
  const n =
    1000 - Number((await db.query("SELECT count(*) n FROM content_items WHERE kind='media'")).rows[0].n);
  const names = ['Abend am See', 'Küstenweg', 'Sandstein', 'Nordlicht', 'Talsperre', 'Bergsilhouette'];
  const rows = Array.from({ length: n }, (_, i) => ({
    id: randomUUID(),
    digest: createHash('sha256')
      .update(images[i % 18])
      .digest('hex'),
    name: 'atlas-' + i + '.png',
    meta: {
      ...metadata(),
      title: trans(names[i % 6] + ' · ' + String(i + 1).padStart(3, '0'), 'Lake ' + i),
      tags: ['atlas'],
      collections: [i % 2 ? 'Reisen' : 'Landschaft', 'Bildarchiv']
    },
    i
  }));
  const dir = mediaDirectory(true);
  for (let i = 0; i < n; i += 24)
    await Promise.all(
      rows.slice(i, i + 24).map((x) => writeFile(join(dir, x.id), images[x.i % 18], { flag: 'wx' }))
    );
  await db.query(
    `WITH f AS (SELECT uuidv7() medium,* FROM jsonb_to_recordset($1) x(id uuid,digest text,name text,meta jsonb,i integer)), m AS (
 INSERT INTO content_items(id,kind,origin,source_key,version,format,draft)
 SELECT medium,'media','media',id,1,2,jsonb_build_object('fileId',id,'name',name,'hash',digest,'meta',meta) FROM f RETURNING id)
 INSERT INTO assets(id,storage_key,name,mime,width,height,digest,media_id,created_at)
 SELECT f.id,f.id,f.name,'image/png',720,450,digest,m.id,now()-interval '1 day'+i*interval '1 second' FROM f JOIN m ON m.id=f.medium`,
    [JSON.stringify(rows)]
  );
}
const read = (id: string) => transaction((c) => detail(c, id));
const write = async (d: Draft, v: number, live: boolean) => {
  const data = new FormData();
  data.set('draft', JSON.stringify(d));
  data.set('version', String(v));
  return save(d.id, data, live);
};
const sample = async () => (await loadDocument('blog-demo')).document;
const active = () => transaction(state);
const shot = async (p: Page, name: string) => {
  await p.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images]
        .filter((x) => x.getBoundingClientRect().top < innerHeight)
        .map((x) => x.decode().catch(() => null))
    );
  });
  await p.screenshot({ path: '.local/test/media-' + name + '.png', animations: 'disabled' });
};
await mkdir('.local/test', { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1540, height: 980 }, reducedMotion: 'reduce' });
page.setDefaultTimeout(45000);
const errors: string[] = [];
page.on('pageerror', (e) => {
  errors.push(e.message);
  console.log('page error', e.message);
});
const btn = (name: string) => page.getByRole('button', { name, exact: true });
const field = (name: string) => page.getByLabel(name, { exact: true });
const match = expect.configure({ timeout: 30000 });
const find = field('Medien durchsuchen');
const card = page.locator('.card').first();
async function login() {
  await page.goto(origin + '/login');
  await field('E-Mail-Adresse').fill(owner);
  await field('Passwort').fill(password);
  await btn('Anmelden').click();
  await page.getByRole('link', { name: 'Medien', exact: true }).click();
  await match(card).toBeVisible();
}
try {
  run('migrate');
  const buf = await art(1);
  const orphan = await transaction((c) => storeImage(buf, 'Altbestand.png', c));
  run('migrate');
  run('migrate');
  assert.equal((await db.query('SELECT media_id FROM assets WHERE media_id IS NULL')).rowCount, 0);
  const prepared = await prepareImage(buf, 'Wiederanlauf.png');
  const retry = randomUUID();
  await assert.rejects(
    transaction(async (c) => {
      await persistImage(prepared, c, false, retry);
      throw Error('interrupt');
    }),
    /interrupt/
  );
  const recovered = await transaction((c) => ingest(c, prepared, retry));
  assert.deepEqual(await transaction((c) => ingest(c, prepared, retry)), recovered);
  assert.notEqual(orphan.id, recovered.file);
  run('import');
  await provision(owner, password);
  await start();
  assert.equal((await fetch(origin + '/library')).status, 401);
  assert.equal((await fetch(origin + '/thumb/' + orphan.id)).status, 401);
  await login();
  await field('Datei hochladen').setInputFiles({
    name: 'Seeblick.png',
    mimeType: 'image/png',
    buffer: await art(2)
  });
  await match(page.locator('.version').first()).toContainText('Seeblick');
  const id = (await browse(new URLSearchParams({ q: 'Seeblick' }))).rows[0].id;
  let info = await read(id);
  const first = info.files[0].id;
  await status(first);
  await start();
  await page.goto(origin + '/medien');
  await find.fill('Seeblick');
  await match(page.locator('.card')).toHaveCount(1);
  // Delay a duplicate detail request. It must not reset newer input.
  const slow = '**/library?id=' + id;
  await page.route(slow, async (route) => {
    await delay(850);
    await route.continue();
  });
  await card.click();
  await btn('Details').click();
  await field('Anzeigename').fill('Morgen am See');
  await field('Standard-Alt-Text').fill('Warmes Morgenlicht');
  await delay(1100);
  await match(field('Anzeigename')).toHaveValue('Morgen am See');
  await match(field('Standard-Alt-Text')).toHaveValue('Warmes Morgenlicht');
  await page.unroute(slow);
  await btn('EN').click();
  await field('Standard-Alt-Text').fill('Early light');
  await field('Tags').fill('Panorama, Morgen');
  await field('Sammlungen').fill('Landschaft, Blog');
  await field('Quelle').fill('Testarchiv');
  await field('Rechtehinweis').fill('Private note');
  await btn('Angaben speichern').click();
  await match(page.getByRole('status')).toContainText('Gespeichert');
  for (const q of ['Seeblick', 'Panorama', 'Early light', 'Testarchiv', 'Morgen am See'])
    assert.equal((await browse(new URLSearchParams({ q }))).rows[0]?.id, id, q);
  const draft = (await sample()).draft;
  draft.image.src = privateUrl(first);
  draft.image.alt = trans('Lokaler Text', '');
  draft.sections[1].comparison.a.image.src = draft.image.src;
  draft.sections[1].comparison.a.image.decorative = { de: true, en: false };
  await write(draft, 1, false);
  const second = {
    ...structuredClone(draft),
    id: await create(),
    title: trans('Bilder der Küste', 'Coastal views'),
    slugs: trans('blog/bilder', 'blog/photos')
  };
  await write(second, 1, false);
  await status(first);
  await write(draft, 2, true);
  await write(second, 2, true);
  const initial = await active();
  const outputs = async (s: string) =>
    (await db.query('SELECT post FROM delivery_posts WHERE slug=$1', [s])).rows[0].post;
  const de = await outputs(draft.slugs.de),
    en = await outputs(draft.slugs.en);
  assert.equal(de.image.alt, 'Lokaler Text');
  assert.equal(en.image.alt, 'Early light');
  assert.equal(de.sections[1].comparison.a.image.alt, '');
  assert.ok(!JSON.stringify(en).includes('Private note'));
  await status(first, 200);
  await btn('Versionen').click();
  await field('Neue Dateiversion').setInputFiles({
    name: 'Abendlicht.png',
    mimeType: 'image/png',
    buffer: await art(5)
  });
  await match(page.locator('.version').first()).toContainText('V2');
  info = await read(id);
  const file = info.files[0].id;
  await status(file);
  assert.equal((await outputs(draft.slugs.de)).image.src, de.image.src);
  const payload = { action: 'replace', id, version: info.version, generation: info.generation, file };
  const picks = info.uses.filter((u) => u.stage === 'Entwurf' && u.pointer === '/image/src');
  const stale = await commandFor({ ...payload, picks: [picks[0]], review: true });
  assert.ok('candidate' in stale && stale.candidate);
  const candidate = stale.candidate;
  await commandFor({
    id,
    version: info.version,
    action: 'save',
    meta: { ...info.meta, alt: trans('Neu', 'Replacement') }
  });
  await assert.rejects(
    transaction((c) => activate(c, candidate)),
    /inzwischen/
  );
  await assert.rejects(commandFor({ ...payload, picks, review: true }), /konflikt/);
  info = await read(id);
  await btn('Verwendungen aktualisieren').click();
  await page.locator('.difference input').first().check();
  await btn('Nur als Entwurf').click();
  await match(page.getByRole('alert')).toContainText('Versionskonflikt');
  await btn('Schließen').click();
  const edited = info.uses.find((u) => u.stage === 'Entwurf' && u.dirty)!;
  const original = edited.key === draft.id ? draft : second;
  await write(original, edited.version, true);
  await transaction(async (c) => {
    await reindex(c);
    await reindex(c);
  });
  info = await read(id);
  assert.equal(info.uses.filter((u) => u.stage === 'Entwurf').length, 8);
  const other = await loadDocument(second.id);
  await write(
    { ...other.document.draft, description: trans('Geheim', 'Confidential') },
    other.document.version,
    false
  );
  await assert.rejects(
    commandFor({
      ...payload,
      version: info.version,
      generation: info.generation,
      picks: info.uses.filter((u) => u.stage === 'Entwurf'),
      review: true
    }),
    /konflikt/
  );
  info = await read(id);
  await assert.rejects(
    commandFor({
      ...payload,
      version: info.version,
      generation: info.generation,
      picks: info.uses.filter((u) => u.stage === 'Entwurf'),
      review: true
    }),
    /Entwurfsänderungen/
  );
  console.log('B–E upload, restart, exact reference versions, alternate text and conflicts OK');
  await populate();
  const measure = async (label: string, act: () => Promise<unknown>) => {
    const start = Date.now();
    await page.evaluate(() => performance.clearResourceTimings());
    const done = page.waitForResponse(
      (r) => r.url().includes('/library?') && r.url().includes('offset=')
    );
    await act();
    const response = await done;
    const body: Listing = await response.json();
    assert.equal(body.total, 1000);
    assert.equal(body.rows.length, 24);
    await match(page.locator('.card')).toHaveCount(24);
    await match(card).toHaveAttribute('data-file', body.rows[0].file);
    await page.evaluate(async () => {
      await Promise.all(
        [...document.querySelectorAll<HTMLImageElement>('.card img')].map((img) => img.decode())
      );
    });
    await page.waitForLoadState('networkidle');
    await delay(400);
    const stats = await page.evaluate(() => {
      const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const entries = resources.filter((e) => /\/(thumb|library|private|media)[/?]/.test(e.name));
      return {
        requests: resources.length,
        totalBytes: resources.reduce((s, e) => s + e.transferSize, 0),
        media: entries.length,
        transfer: entries.reduce((s, e) => s + e.transferSize, 0),
        originals: entries.filter((e) => e.name.includes('/private/')).length
      };
    });
    console.log('K', label, JSON.stringify({ ...stats, ms: Date.now() - start }));
    assert.ok(stats.originals === 0 && stats.media <= 34);
  };
  await measure('open', () => page.goto(origin + '/medien'));
  await match(page.locator('.inspectphoto img')).toBeVisible();
  await shot(page, 'uebersicht');
  await measure('search', () => find.fill('atlas'));
  await measure('next', () => btn('Nächste Seite').click());
  await find.fill('zzz-no-result');
  await match(page.getByText('Keine Medien gefunden')).toBeVisible();
  await find.fill('Seeblick');
  await match(page.locator('.card')).toHaveCount(1);
  await card.click();
  await btn('Versionen').click();
  await shot(page, 'versionen');
  await btn('Verwendungen').click();
  await match(page.locator('.usage').first()).toBeVisible();
  await shot(page, 'inspektor');
  await btn('Verwendungen aktualisieren').click();
  const line = page
    .locator('.difference')
    .filter({ hasText: 'Lichtwechsel' })
    .filter({ hasText: 'DE · Dokument · Titelbild · /image/src' });
  await line.locator('input').check();
  await shot(page, 'austausch');
  const before = await active();
  const beforeDe = await outputs(draft.slugs.de),
    beforeEn = await outputs(draft.slugs.en);
  await btn('Zur Freigabe prüfen').click();
  await page.waitForURL(/\/preview\//);
  await status(file);
  await btn('Diesen Stand veröffentlichen').click();
  await page.waitForURL(origin + '/');
  await status(file, 200);
  const now = await outputs(draft.slugs.de);
  assert.equal(now.image.src, origin + '/media/' + file);
  assert.equal(now.image.srcDark, beforeDe.image.srcDark);
  assert.deepEqual(now.sections, beforeDe.sections);
  assert.deepEqual((await outputs(draft.slugs.en)).sections, beforeEn.sections);
  assert.equal((await outputs(draft.slugs.en)).image.src, beforeEn.image.src);
  assert.notEqual((await outputs(second.slugs.de)).description, 'Geheim');
  const newer = await active();
  await transaction((c) => rollback(c, before.release_id, newer.generation));
  assert.deepEqual(await outputs(draft.slugs.de), beforeDe);
  await page.goto(origin + '/editor/blog-demo?section=&locale=en');
  await match(field('Titel')).toBeVisible();
  await field('Titel').fill('Unsaved words');
  const choose = btn('Titelbild aus Medien wählen');
  await choose.focus();
  await page.keyboard.press('Enter');
  await match(find).toBeFocused();
  await match(page.locator('.card')).toHaveCount(24);
  await match(page.locator('.picker .inspectphoto img')).toBeVisible();
  await match(page.locator('.picker .version')).toHaveCount(2);
  await shot(page, 'waehler');
  await page.keyboard.press('Escape');
  await match(choose).toBeFocused();
  await match(field('Titel')).toHaveValue('Unsaved words');
  await btn('Dunkle Variante aus Medien wählen').click();
  await find.fill('Seeblick');
  await match(page.locator('.card')).toHaveCount(1);
  await card.click();
  await page.locator('.version').last().click();
  await btn('V1 übernehmen').click();
  await match(field('Titel')).toHaveValue('Unsaved words');
  await match(page.locator('.picture').nth(1).locator('option:checked')).toHaveText('Seeblick.png');
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    storageState: await page.context().storageState()
  });
  await mobile.goto(origin + '/medien');
  await match(mobile.locator('.card')).toHaveCount(24);
  const scroll = mobile.locator('.scroll');
  await scroll.evaluate((el) => (el.scrollTop = 370));
  await mobile.locator('.card').nth(5).click();
  await match(mobile.locator('.inspector')).toBeVisible();
  await shot(mobile, 'mobil');
  await mobile.getByRole('button', { name: 'Zurück zu Medien' }).click();
  assert.ok(await scroll.evaluate((el) => el.scrollTop > 0));
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  await mobile.close();
  assert.deepEqual(errors, []);
  assert.ok((await loadDocument(draft.id)).assets.length <= 10);
  console.log('D E J K selective release, rollback, private draft, keyboard, picker and mobile OK');
  const fresh = await read(id);
  const several = fresh.uses.filter((u) => u.stage === 'Entwurf' && u.file === first).slice(0, 2);
  await commandFor({
    ...payload,
    version: fresh.version,
    generation: fresh.generation,
    picks: several,
    review: false
  });
  assert.equal((await read(id)).uses.filter((u) => u.stage === 'Entwurf' && u.file === file).length, 3);
  await commandFor({ id, action: 'archive', archive: true, version: fresh.version });
  assert.equal((await browse(new URLSearchParams({ q: 'Seeblick' }))).count, 0);
  await status(first, 200);
  await commandFor({ id, action: 'archive', archive: false, version: (await read(id)).version });
  const exp = await read(id);
  await commandFor({
    id,
    action: 'save',
    version: exp.version,
    meta: { ...exp.meta, expiry: '2000-01-01' }
  });
  await status(first);
  await commandFor({ id, action: 'save', version: (await read(id)).version, meta: exp.meta });
  await status(first, 200);
  await commandFor({
    id,
    action: 'block',
    version: (await read(id)).version,
    file,
    generation: (await active()).generation
  });
  await status(file);
  const g = await active();
  await assert.rejects(
    transaction((c) => rollback(c, newer.release_id, g.generation)),
    /gesperrt/
  );
  await transaction((c) => rollback(c, initial.release_id, g.generation));
  console.log('I archive, no-store, expiry, blocked release, earlier release OK');
} catch (e) {
  await shot(page, 'debug').catch(() => {});
  throw e;
} finally {
  await browser.close();
  await stop();
  await Promise.all([db.end(), reader.end()]);
}
