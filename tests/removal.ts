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
  await page.locator('dialog[open] img').evaluateAll(async (images) => {
    for (const image of images) await (image as HTMLImageElement).decode();
  });
  await page.screenshot({ path: join(shots, name + '.png') });
}
const e = expect.configure({ timeout: 40000 });
page.setDefaultTimeout(45000);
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

import { privateUrl, trans } from '../src/lib/content.ts';
import { receive, detail, commandFor } from '../src/lib/server/library.ts';
import { freeze, identity } from '../src/lib/server/records.ts';
import sharp from 'sharp';
import { derive, imagePlan } from '../src/lib/server/pictures.ts';
import { prepareImage } from '../src/lib/server/media.ts';
async function upload(color: string, id?: string) {
  const f = new FormData();
  f.set('retry', crypto.randomUUID());
  if (id) {
    f.set('id', id);
    f.set('version', '1');
  }
  const data = await sharp({ create: { width: 1700, height: 960, channels: 3, background: color } })
    .png()
    .toBuffer();
  f.set('file', new File([new Uint8Array(data)], 'Motiv.png', { type: 'image/png' }));
  assert.deepEqual(await derive(await prepareImage(data, 'environment.loghdr.webp')), []);
  return receive(f);
}
import { deletion, erase, cleanup } from '../src/lib/server/removal.ts';
import { mediaDirectory } from '../src/lib/server/db.ts';
import { existsSync } from 'node:fs';
const check = (id: string) => transaction((c) => deletion(c, id));
const inspect = async (id: string) => {
  const plan = await check(id);
  assert.deepEqual(plan.problems, []);
  assert.ok(plan.total > 0);
  assert.equal(plan.entries.length, 4);
  const keys = (
    await db.query('SELECT storage_key FROM assets WHERE id=ANY($1)', [plan.entries.map((x) => x.file)])
  ).rows.map((r) => join(mediaDirectory(), r.storage_key));
  assert.ok(keys.every((k) => existsSync(k)));
  return { op: { id, action: 'delete', version: plan.version, signature: plan.signature }, keys };
};
try {
  const unused = await upload('#f29c07'),
    free = await inspect(unused.id);
  await page.goto('/medien?id=' + unused.id);
  await button('Löschen').click();
  await e(button('Endgültig löschen')).toBeVisible();
  await shot('Medien-Loeschpruefung');
  const post = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/library')
  );
  await button('Endgültig löschen').click();
  const saved = await post;
  assert.ok(saved.ok(), await saved.text());
  assert.ok(!free.keys.some((f) => existsSync(f)));
  assert.equal((await db.query('select from assets where media_id=$1', [unused.id])).rowCount, 0);
  const resume = await inspect((await upload('#999999')).id);
  await assert.rejects(erase(resume.op, true), /interrupt/);
  assert.ok(resume.keys.every((k) => existsSync(k)));
  assert.equal((await cleanup()).cleaned, 4);
  assert.equal((await cleanup()).cleaned, 0);
  assert.ok(!resume.keys.some((k) => existsSync(k)));
  const m = await upload('#0d805e'),
    title = trans('Beispiel', 'Sample'),
    src = privateUrl(m.file),
    image = { src, alt: title };
  const dark = await upload('#182639');
  const race = await inspect(m.id),
    old = await inspect(dark.id);
  let conflict: Promise<void> | undefined;
  await transaction(async (c) => {
    const p = await identity(c, 'page', 'image-check', {
      template: 'standard',
      pageSpec: 1,
      title,
      description: title,
      position: { slug: trans('bildprobe', 'image-check') },
      sections: [
        { type: 'hero', id: 'large', title, headline: title, image },
        {
          type: 'cardGrid',
          id: 'cards',
          title,
          list: [{ id: 'one', title, image, href: 'https://example.test/' }]
        },
        { type: 'image', id: 'night', title, image: { ...image, srcDark: privateUrl(dark.file) } }
      ]
    });
    await reindex(c, p);
    // Keep this write open until the deletion has reached the conflicting lock.
    conflict = assert.rejects(erase(race.op), /Verwendung/);
    let waited = false;
    for (let i = 0; i < 200; i++) {
      if (
        (
          await c.query(
            "SELECT FROM pg_locks WHERE relation='content_items'::regclass AND mode='ShareRowExclusiveLock' AND NOT granted"
          )
        ).rowCount
      ) {
        waited = true;
        break;
      }
      await c.query('SELECT pg_sleep(0.025)');
    }
    assert.ok(waited);
    return p;
  });

  await conflict;
  assert.ok((await check(m.id)).problems.some((p) => p.link));
  const inactive = await edit('image-check', (d) => {
    d.sections[2]._alternatives = { spare: { src: privateUrl(dark.file) } };
    delete d.sections[2].image.srcDark;
  });
  await assert.rejects(erase(old.op), /Verwendung/);
  assert.ok((await check(dark.id)).problems.some((p) => p.why.startsWith('Entwurf')));
  await transaction((c) => freeze(c, inactive));
  const cleared = await edit('image-check', (d) => {
    delete d.sections[2]._alternatives;
  });
  assert.ok((await check(dark.id)).problems.some((p) => p.why.startsWith('Revision')));
  const alternate = await upload('#182639');
  const op = { action: 'group', id: alternate.id, version: 1, source: alternate.file, file: dark.file };
  await assert.rejects(commandFor({ ...op, role: 'width' }), /Breite/);
  await commandFor({ ...op, role: 'dark' });
  assert.ok(
    (await transaction((c) => detail(c, alternate.id))).variants.some(
      (v) => v.role === 'dark' && v.id === dark.file
    )
  );
  await commandFor({ ...op, version: 2, role: 'detach' });
  assert.ok(
    !(await transaction((c) => detail(c, alternate.id))).variants.some((v) => v.id === dark.file)
  );
  assert.ok(old.keys.every((k) => existsSync(k)));
  await publish(cleared);
  await back();
  await upload('#123456', m.id);
  assert.ok((await check(m.id)).problems.some((p) => p.why.includes('Freigabe')));
  assert.ok(race.keys.every((k) => existsSync(k)));
  await assert.rejects(edit('image-check', (d) => (d.sections[0].image.src = privateUrl(unused.file))));
  console.log(
    'Free + derivatives, interrupted resume, concurrent reuse, inactive, history, V2, late edit protected'
  );
} finally {
  await close();
  await browser.close();
  await db.end();
}
