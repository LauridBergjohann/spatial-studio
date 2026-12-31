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
  await page.locator('.films article img').evaluateAll(async (images) => {
    for (const image of images) await (image as HTMLImageElement).decode();
  });
  await page.screenshot({ path: join(shots, name + '.png') });
}
const e = expect.configure({ timeout: 40000 });
page.setDefaultTimeout(20000);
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
import { samples } from './samples.ts';
import { localize } from '../src/lib/content.ts';
const open = async (x: Fields, s: Fields) => {
  await page.goto('/seiten?id=' + x.id + '&section=' + s.id);
  const node = page.locator('#section-' + s.id);
  await e(node.getByLabel('Überschrift', { exact: true }).first()).toBeVisible();
  return node;
};
const save = async () => {
  await button('Speichern').click();
  await e(page.locator('.desk [role=status]')).toHaveText('Entwurf gespeichert');
};

import { films, addVideo } from '../src/lib/server/videos.ts';
import { privateUrl, trans } from '../src/lib/content.ts';
import { receive } from '../src/lib/server/library.ts';
const randomUUID = () => crypto.randomUUID();
const data = (name: string, bytes: Buffer, id?: string, version = 1) => {
  const d = new FormData();
  d.set('retry', randomUUID());
  d.set('file', new File([new Uint8Array(bytes)], name));
  if (id) {
    d.set('id', id);
    d.set('version', String(version));
  }
  return d;
};

try {
  const refs = (await transaction(films)).external;
  assert.equal(refs.filter((f) => f.provider === 'html5').length, 4);
  assert.equal(refs.filter((f) => f.provider === 'youtube').length, 1);
  assert.ok(refs.some((f) => f.uses.some((u) => u.role === 'Blogteaser')));
  page.setDefaultTimeout(120000);
  await page.goto('/medien');
  await page.getByLabel('Medientyp').selectOption('video');
  await e(page.locator('[data-provider]')).toHaveCount(5);
  await shot('Medien-Videos');
  const example = await read('sections'),
    section = example.draft.sections.find((s: Fields) => s.video?.provider === 'youtube');
  const box = await open(example, section);
  await box.getByRole('button', { name: 'Aus Medien wählen' }).first().click();
  await page.locator('[data-provider=youtube] button').click();
  await e(box.locator('input[type=url]').first()).toHaveValue(section.video.src);
  const web = await page.context().newPage();
  web.setDefaultTimeout(120000);
  web.on('pageerror', (err) => console.log('site', err.message));
  console.log('Library, poster, embed selection');
  let third = 0;
  await web.route(/https:\/\/[^/]*youtube/, async (r) => {
    third++;
    await r.abort();
  });
  await web.goto(site + '/de/' + (await content(example.id, 'de')).slug, {
    waitUntil: 'domcontentloaded'
  });
  const consent = web.locator('#' + section.id + ' button.consent');
  await e(consent).toBeVisible();
  await consent.scrollIntoViewIfNeeded();
  await web.waitForLoadState('networkidle');
  await web.waitForFunction(() => Object.keys(history.state ?? {}).some((k) => k.includes('sveltekit')));
  assert.equal(third, 0);
  await consent.press('Enter');
  await e(web.locator('#' + section.id + ' iframe')).toHaveAttribute('src', /youtube/);
  await e.poll(() => third).toBeGreaterThan(0);
  console.log('Embed consent + failure');
  const address = { action: 'video', provider: 'html5', src: 'https://example.invalid/a.mp4' };
  const { id } = await addVideo(address);
  const v = { ...address, id, version: 1, src: 'https://example.invalid/b.mp4' };
  await addVideo(v);
  await assert.rejects(addVideo(v), /Versionskonflikt/);
  for (const ext of ['webm', 'mp4']) {
    const movie = await page.evaluate(
      async (mimeType) => {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 90;
        const ctx = canvas.getContext('2d')!;
        const stream = canvas.captureStream(12);
        const recorder = new MediaRecorder(stream, { mimeType });
        const chunks: Blob[] = [];
        recorder.ondataavailable = (e) => chunks.push(e.data);
        const done = new Promise<void>((ok) => (recorder.onstop = () => ok()));
        recorder.start();
        for (let n = 0; n < 10; n++) {
          ctx.fillStyle = n % 2 ? '#2a606c' : '#d09162';
          ctx.fillRect(0, 0, 160, 90);
          await new Promise((r) => setTimeout(r, 110));
        }
        recorder.stop();
        await done;
        stream.getTracks().forEach((t) => t.stop());
        return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()));
      },
      ext === 'webm' ? 'video/webm;codecs=vp8' : 'video/mp4;codecs=vp9'
    );
    const film = await receive(data('Test.' + ext, Buffer.from(movie)));
    const src = privateUrl(film.file);
    const chunk = await page.request.get(src, { headers: { Range: 'bytes=5-35' } });
    assert.equal(chunk.status(), 206);
    assert.deepEqual(await chunk.body(), Buffer.from(movie.slice(5, 36)));
    await page.goto('/medien?id=' + film.id);
    const player = page.locator('video').first();
    await player.evaluate(async (v) => {
      if (!(v instanceof HTMLVideoElement)) throw Error('Expected player');
      await v.play();
      if (v.videoWidth !== 160) throw Error('play');
      v.pause();
    });
    console.log(ext, 'range + playback');
    if (ext === 'mp4') continue;
    const {
      rows: [post]
    } = await db.query("SELECT * FROM content_items WHERE kind='post' AND draft ? 'teaserFrom' LIMIT 1");
    const get = async (l: string) => {
      const r = await fetch(site + '/api/pages/' + post.draft.slugs[l] + '?lang=' + l);
      assert.equal(r.status, 200);
      return (await r.json()).article;
    };
    const before = await get('de'),
      en = await get('en');

    const track = await receive(
      data('Track.vtt', Buffer.from('WEBVTT\n\n00:00:00.010 --> 00:00:00.900\nText\n'))
    );
    const p = await edit(post.draft.teaserFrom, (d) => {
      d.sections[0].video.src = src;
    });
    const moviePage = await edit('sections', (d) => {
      d.sections.find((s: Fields) => s.id === section.id).video = {
        provider: 'html5',
        src,
        label: trans('Film', 'Movie'),
        captions: [{ src: privateUrl(track.file), language: 'de', label: trans('Deutsch', 'German') }]
      };
    });
    console.log('Hero + player');
    await publish(p, moviePage);
    const live = await get('de');
    assert.ok(live.teaser.src.endsWith(film.file));
    assert.equal(live.teaser.poster, before.image.src);
    await web.goto(site + '/de/' + (await content(example.id, 'de')).slug, {
      waitUntil: 'domcontentloaded'
    });
    const vid = web.locator('#' + section.id + ' video').first();
    await vid.scrollIntoViewIfNeeded();
    await vid.evaluate(async (v) => {
      if (!(v instanceof HTMLVideoElement)) throw Error('Expected player');
      v.muted = true;
      await v.play();
      v.textTracks[0].mode = 'showing';
    });
    await e.poll(() => vid.evaluate((v) => (v as HTMLVideoElement).textTracks[0]?.cues?.length)).toBe(1);
    await back();
    assert.deepEqual(await get('de'), before);

    // Override the inherited project media for this post only. Both languages
    // must use the private file through the normal delivery and poster paths.
    await page.goto('/editor/' + post.source_key + '?section=&locale=en');
    await e(button('EN')).toHaveAttribute('aria-pressed', 'true');
    await button('DE').click();
    const cover = page.locator('.intro-media');
    await cover.getByLabel('Titelmedium').selectOption('own');
    await cover.getByLabel('Nächste Auswahl für DE und EN').check();
    await cover.getByRole('button', { name: 'Aus Medien wählen' }).click();
    await page.locator('[data-file="' + film.file + '"]').click();
    await button('V1 übernehmen').click();
    await e(cover.getByRole('link', { name: 'Dateiversion ansehen' })).toHaveAttribute('href', src);
    await button('Speichern').click();
    await e.poll(async () => (await read(post.source_key)).draft.coverVideo?.src).toBe(src);
    const own = await read(post.source_key);
    assert.equal(own.draft.teaserFrom, undefined);
    try {
      await publish(own);
      for (const locale of ['de', 'en']) {
        const article = await get(locale);
        assert.equal(article.teaser.src, process.env.ORIGIN + '/media/' + film.file);
        assert.equal(article.teaser.poster, article.image.src);
        assert.equal(article.teaser.label, own.draft.title[locale]);
        const res = await fetch(article.teaser.src, { headers: { Range: 'bytes=5-35' } });
        assert.equal(res.status, 206);
        assert.deepEqual(Buffer.from(await res.arrayBuffer()), Buffer.from(movie.slice(5, 36)));
      }
      await web.goto(site + '/de/' + post.draft.slugs.de, { waitUntil: 'domcontentloaded' });
      const teaser = web.locator('video').first();
      await teaser.scrollIntoViewIfNeeded();
      const playing = await teaser.evaluate(async (node) => {
        if (!(node instanceof HTMLVideoElement)) throw Error('Expected title video');
        node.muted = true;
        await node.play();
        const result = { src: node.currentSrc, width: node.videoWidth };
        node.pause();
        return result;
      });
      assert.equal(playing.width, 160);
      assert.ok(playing.src.endsWith(film.file));
    } finally {
      await back();
    }
    assert.deepEqual(await get('de'), before);
    assert.deepEqual(await get('en'), en);
    console.log('Independent blog title video, both languages, range and rollback');
  }
  console.log(
    'Four direct, embed on Enter only, provider failure, pick, versioning, WebM/MP4 playback, ranges, track, hero, blog, rollback'
  );
} finally {
  await close();
  await browser.close();
  await db.end();
}
