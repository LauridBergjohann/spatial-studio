import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { owner } from './browser-owner.ts';
import { randomUUID } from 'node:crypto';
import { join, isAbsolute } from 'node:path';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, rollback } from '../src/lib/server/publication.ts';
import { trans, type Fields } from '../src/lib/content.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!,
  origin = process.env.ORIGIN!,
  shots = process.env.TEST_SHOTS;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const initial = await transaction(state);
const browser = await chromium.launch({
  args: [
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader'
  ],
  timeout: 180000
});
const { page: p, close } = await owner(browser);
p.setDefaultTimeout(105000);
const e = expect.configure({ timeout: 108000 });
const button = (name: string) => p.getByRole('button', { name, exact: true });
const errors: string[] = [];
p.on('pageerror', (err) => errors.push(err.message));
const shot = async (name: string) => {
  if (shots) {
    assert.ok(isAbsolute(shots));
    await p.screenshot({ path: join(shots, name + '.png') });
  }
};
const get = async (path = '/spatial') => (await p.request.get(path)).json();
const send = async (q: Fields, path = '/structure') => {
  const r = await p.request.post(path, { headers: { origin }, data: q, timeout: 180000 });
  const data = await r.json();
  assert.equal(r.status(), 200, q.action + ' ' + (data.message ?? ''));
  return data;
};
const read = async (path: string, status = 200) => {
  const r = await fetch(site + path, { redirect: 'manual' });
  assert.equal(r.status, status, path);
  return r;
};
const api = async (path: string) =>
  (await read('/api/pages' + path.slice(3) + '?lang=' + path.slice(1, 3))).json();
const restore = async () => {
  await transaction(async (c) => {
    const active = await state(c);
    if (active.release_id !== initial.release_id)
      await rollback(c, initial.release_id, active.generation);
  });
};
try {
  const before = await get();
  const home = before.docs.find((d: Fields) => d.kind === 'scene' && d.source_key === 'home');
  const bus = home.draft.placements.find((x: Fields) => x.key === 'california');
  const menu = before.rows.find((x: Fields) => x.area === 'main');
  const root = home.draft.pageId;
  const page = await send({ action: 'create', parent: root });
  const { draft } = await get('/structure?id=' + page.id);
  const suffix = page.id.slice(-8);
  draft.title = trans('Labor ' + suffix, 'Lab ' + suffix);
  draft.description = trans('Kameraprobe', 'Camera test');
  draft.sections = [
    {
      type: 'richText',
      id: 'intro',
      title: draft.title,
      blocks: [{ type: 'paragraph', text: draft.description }]
    }
  ];
  const saved = await send({ ...page, action: 'save', draft });
  const nav = await get('/structure?id=' + menu.id);
  const target = (id: string) => ({ type: 'internal', targetId: id });
  nav.draft.items.push({ id: randomUUID(), href: target(page.id), label: draft.title, icon: 'boxes' });
  const menuSaved = await send({ action: 'save', id: menu.id, version: nav.version, draft: nav.draft });
  const row = (await get()).rows.find((x: Fields) => x.id === page.id);
  const de = '/de/' + row.path.de;
  await read(de, 404);
  await p.goto('/raeumlich?page=' + page.id, { waitUntil: 'domcontentloaded' });
  await p.getByLabel('Name', { exact: true }).fill('Orbit ' + suffix);
  await p.getByLabel('Erstes Objekt').selectOption(bus.objectId);
  await button('Szene anlegen').click();
  await e(p.locator('.tree [data-key]')).toHaveCount(1);
  await button('Kamera').click();
  const x = p.getByLabel('Kameraposition X');
  const next = Number(await x.inputValue()) + 0.017;
  await x.fill(String(next));
  await x.blur();
  await p.getByRole('button', { name: /Übergänge ·/ }).click();
  await p.getByLabel('Szene zu Szene').selectOption(home.id);
  await button('Beide Richtungen anlegen').click();
  await button('Speichern').click();
  await e(button('Speichern')).toBeDisabled();
  await e(p.locator('.commands')).toContainText('Gespeichert');
  const pack = await get();
  const find = (pid: string) =>
    pack.docs.find((x: Fields) => x.kind === 'scene' && x.draft.pageId === pid);
  const scene = find(page.id);
  assert.equal(scene.draft.camera.position[0], next);
  assert.equal(scene.draft.transitions.length, 1);
  const first = scene.draft.placements[0];
  first.target = target(root);
  const again = structuredClone(first);
  again.key = randomUUID();
  again.pose.position[0] -= 0.28;
  again.target = home.draft.transitions.find((x: Fields) => x.profile === 'blog').target;
  scene.draft.placements.unshift(again);
  const changed = await send(
    { action: 'save', edits: [{ id: scene.id, version: scene.version, draft: scene.draft }] },
    '/spatial'
  );
  const selection = [saved, menuSaved, ...changed.saved, { id: home.id, version: find(root).version }];
  const proof = await send({ action: 'prepare', selection });
  assert.ok(proof.changes.some((x: Fields) => x.id === page.id && x.impact?.length));
  assert.ok(proof.overrides.some((x: Fields) => x.fields.includes('lokales Ziel')));
  const iframe = await p.goto('/proof/' + proof.release + '?lang=de&document=' + page.id, {
    waitUntil: 'domcontentloaded'
  });
  assert.equal(iframe?.status(), 200);
  assert.equal(await p.locator('script').count(), 0);
  await e(p.locator('body')).toContainText(draft.description.de);
  await read(de, 404);
  await send({ action: 'activate', release: proof.release });
  const w = await browser.newPage({
    baseURL: site,
    reducedMotion: 'reduce',
    viewport: { width: 1670, height: 910 }
  });
  w.on('pageerror', (err) => errors.push(err.message));
  w.setDefaultTimeout(80000);
  await w.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  for (const lang of ['de', 'en']) {
    const url = '/' + lang + '/' + row.path[lang];
    const shown = await api(url);
    const space = shown.spatial;
    assert.equal(space.scene.camera.position[0], next);
    assert.equal(space.scene.placements.length, 2);
    const [one, two] = space.scene.placements;
    assert.equal(one.object.id, two.object.id);
    assert.notEqual(one.id, two.id);
    assert.notEqual(one.href, two.href);
    assert.deepEqual(one.position, again.pose.position);
    const source = await api('/' + lang);
    assert.equal(shown.stageGeneration, source.stageGeneration);
    assert.ok(source.spatial.rules.some((r: Fields) => r.href === url && r.reverse));
    assert.ok(space.rules.some((r: Fields) => r.href === source.spatial.scene.href && r.reverse));
    await w.goto('/' + lang);
    const native = w.locator('.site-header a[href="' + url + '"]:visible').first();
    await native.focus();
    await w.keyboard.press('Enter');
    await e(w).toHaveURL(site + url);
    await e(w.locator('h1')).toHaveCount(1);
    await e(w.locator('[data-spatial-hero]')).toHaveCount(1);
    await e(w.locator('body')).toContainText(draft.description[lang as 'de' | 'en']);
    await w.evaluate(() => document.fonts.ready);
    for (const width of [1200, 1366, 1600, 1920, 1670]) {
      await w.setViewportSize({ width, height: 910 });
      await e(native).toBeVisible();
      const bounds = await w.locator('.site-header').evaluate((header) => {
        const rect = (query: string) => header.querySelector(query)!.getBoundingClientRect();
        const box = rect('.desktop-menu');
        const items = [...header.querySelectorAll('.desktop-menu .ps-main-menu > li')];
        const copy = rect('.satellite .copy');
        return [
          items[0].getBoundingClientRect().left - box.left,
          box.right - items.at(-1)!.getBoundingClientRect().right,
          copy.left,
          innerWidth - copy.right
        ];
      });
      assert.ok(
        bounds.every((v) => v >= -0.5),
        width + ' ' + bounds.join(' ')
      );
    }
    if (shots) await w.screenshot({ path: join(shots, 'Neue-Szene-' + lang + '.png') });
    await w.goBack();
    await e(w).toHaveURL(site + '/' + lang);
  }
  await w.close();
  assert.deepEqual(errors, []);
  await restore();
  await read(de, 404);
  console.log(
    'New standard page, first section, camera, two instances, explicit links, reciprocal scene pair, menu, private proof and rollback passed'
  );
} catch (err) {
  console.log(
    (await p.locator('[role=alert]').allTextContents()).join(' ').slice(0, 200),
    errors.slice(0, 3)
  );
  await shot('Szene-Fehler');
  throw err;
} finally {
  await close();
  await browser.close();
  await restore();
  await db.end();
}
