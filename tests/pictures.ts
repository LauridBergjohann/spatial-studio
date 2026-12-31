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
  await page.locator('.sizes img').evaluateAll(async (images) => {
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
import { identity } from '../src/lib/server/records.ts';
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
try {
  const plan = await transaction((c) => imagePlan(c));
  assert.equal(plan.uncertain.length, 0);
  assert.deepEqual([plan.originals, plan.widths, plan.thumbnails, plan.uses], [46, 46, 40, 66]);
  if (plan.changes) await transaction((c) => imagePlan(c, plan.signature));
  assert.equal((await transaction((c) => imagePlan(c))).changes, 0);
  const m = await upload('#0d805e'),
    title = trans('Beispiel', 'Sample'),
    src = privateUrl(m.file),
    image = { src, alt: title };
  const dark = await upload('#182639');
  const doc = await transaction(async (c) => {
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
    return p;
  });
  const variants = async () => (await transaction((c) => detail(c, m.id))).variants;
  const original = await variants();
  assert.equal(original.length, 3);
  assert.ok(original.every((v) => v.width < 1700 && v.source === m.file));
  const status = async (id: string) =>
    (await fetch(process.env.ORIGIN + '/media/' + id, { method: 'HEAD' })).status;
  assert.equal(await status(original[0].id), 404);
  await page.goto('/medien?id=' + m.id);
  await button('Versionen').click();
  await e(page.getByText('Varianten · V1')).toBeVisible();
  await page.getByText('Varianten · V1').scrollIntoViewIfNeeded();
  await shot('Medien-Varianten');
  const grouped = (
    await db.query(
      "SELECT DISTINCT d.id,d.version FROM image_links v JOIN content_items d ON d.id=v.owner WHERE proof='model'"
    )
  ).rows;
  const one = await publish(doc, ...grouped);
  const url = site + '/de/bildprobe';
  async function sample(width: number, dpr: number, theme: 'light' | 'dark') {
    const ctx = await browser.newContext({
        viewport: { width, height: 860 },
        colorScheme: theme,
        deviceScaleFactor: dpr,
        reducedMotion: 'reduce'
      }),
      web = await ctx.newPage();
    try {
      const sizes = new Map<string, number>();
      web.on('response', async (r) => {
        if (r.url().includes('/media/')) sizes.set(r.url(), Number(r.headers()['content-length']));
      });
      await web.goto(url, { waitUntil: 'domcontentloaded' });
      const data = [];
      for (const id of ['large', 'cards', 'night']) {
        const img = web.locator('#' + id + ' img').first();
        await img.scrollIntoViewIfNeeded();
        await img.evaluate(async (el: HTMLImageElement) => el.decode());
        const stats = await img.evaluate((el: HTMLImageElement) => ({
          current: el.currentSrc,
          srcset: el.srcset,
          sizes: el.sizes,
          width: el.width,
          ratio: el.naturalWidth / el.naturalHeight,
          html: [el.getAttribute('width'), el.getAttribute('height')],
          y: el.getBoundingClientRect().height
        }));
        assert.ok(stats.sizes && stats.srcset && stats.width > 0);
        assert.deepEqual(stats.html, ['1700', '960']);
        assert.ok(
          stats.srcset.includes(stats.current) || (id === 'night' && stats.current.endsWith(dark.file))
        );
        assert.ok(sizes.get(stats.current)! > 0);
        const pixels = await sharp(Buffer.from(await (await fetch(stats.current)).arrayBuffer()))
          .resize(1, 1)
          .removeAlpha()
          .raw()
          .toBuffer();
        data.push({ ...stats, bytes: sizes.get(stats.current), pixels: [...pixels] });
        assert.ok(Math.abs((await img.boundingBox())!.height - stats.y) < 2);
      }
      console.log(
        width,
        dpr,
        theme,
        data.map((s) => [s.width, s.bytes, s.pixels])
      );
      assert.notEqual(data[0].srcset, data[1].srcset);
      if (width > 1400) assert.ok(data[0].current !== data[1].current);
      if (theme === 'dark') assert.ok(data[2].current.endsWith(dark.file));
      return data;
    } finally {
      await ctx.close();
    }
  }
  const desktop = await sample(1600, 1, 'light'),
    mobile = await sample(370, 1, 'light');
  await sample(390, 2, 'dark');
  assert.notEqual(mobile[0].current, desktop[0].current);
  const fresh = await upload('#a02550', m.id),
    info = await transaction((c) => detail(c, m.id));
  const picks = info.uses
    .filter((u) => u.stage === 'Entwurf' && u.id === doc.id && u.file === m.file)
    .map(({ id, version, locale, locator, pointer, file }) => ({
      id,
      version,
      locale,
      locator,
      pointer,
      file
    }));
  const r = await commandFor({
    id: m.id,
    version: info.version,
    generation: info.generation,
    action: 'replace',
    file: fresh.file,
    review: true,
    picks
  });
  assert.ok(r.candidate);
  await transaction((c) => activate(c, r.candidate!));
  const again = await sample(1600, 1, 'light');
  assert.ok(again.every((x) => x.pixels[0] > 120));
  await back(one);
  const restored = await sample(1600, 1, 'light');
  assert.equal(restored[0].current, desktop[0].current);
  await back();
  console.log('Variants, actual bytes, dark, replacement, rollback');
} finally {
  await close();
  await browser.close();
  await db.end();
}
