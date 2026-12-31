import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, prepare, activate, rollback, reindex, preview } from '../src/lib/server/publication.ts';
import { trans, type Fields } from '../src/lib/content.ts';
import { owner } from './browser-owner.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const initial = await transaction(state);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 120000
});
const { page, close } = await owner(browser);
const e = expect.configure({ timeout: 30000 });
page.setDefaultTimeout(60000);
import { catalogue } from '../src/lib/server/domain-edit.ts';
import { change, identity, type Item } from '../src/lib/server/records.ts';
import { receive, commandFor, detail as mediumDetails } from '../src/lib/server/library.ts';
import { domainSchema } from '../src/lib/domain.ts';
import { privateUrl } from '../src/lib/content.ts';
import sharp from 'sharp';
const upload = async (color: string, id?: string) => {
  const form = new FormData();
  form.set('retry', crypto.randomUUID());
  if (id) {
    form.set('id', id);
    form.set('version', '1');
  }
  const buf = await sharp({ create: { width: 42, height: 28, channels: 3, background: color } })
    .png()
    .toBuffer();
  form.set('file', new File([new Uint8Array(buf)], 'model.png', { type: 'image/png' }));
  return receive(form);
};

const models: Item[] = (
  await db.query("SELECT * FROM content_items WHERE draft->>'domain'='model' ORDER BY id")
).rows;
const [a, ...others] = models;
const read = async (id = a.id): Promise<Item> =>
  (await db.query('SELECT * FROM content_items WHERE id=$1', [id])).rows[0];
async function save(item: Item, patch: Fields) {
  return transaction(async (c) => {
    const x = await change(c, item, { ...item.draft, ...patch });
    await reindex(c, x);
    return x;
  });
}
async function live(...items: Item[]) {
  return transaction(async (c) => {
    const id = await prepare(
      c,
      items.map(({ id, version }) => ({ id, version }))
    );
    await activate(c, id);
    return id;
  });
}
const api = async (l = 'de') => {
  const res = await fetch(site + '/api/models/' + a.source_key + '?lang=' + l);
  assert.equal(res.status, 200);
  return res.json();
};
const status = async (file: string) =>
  (await fetch(process.env.ORIGIN + '/media/' + file, { method: 'HEAD' })).status;
try {
  const old = await api();
  const dom = async (count: number) => {
    const d = await api();
    await page.goto(site + d.href, { waitUntil: 'domcontentloaded' });
    assert.equal(await page.locator('#more-designs').count(), count);
  };
  await dom(1);
  const broken = await save(a, { rank: 1.5 });
  const rows = (await transaction((c) => catalogue(c, new URLSearchParams()))) as Fields;
  assert.ok(rows.rows.find((x: Fields) => x.id === a.id)?.problem);
  await page.goto('/sammlungen?id=' + broken.id);
  const rank = page.getByLabel('Position im Katalog');
  await e(rank).toHaveValue('1.5');
  await rank.fill('7');
  const button = page.getByRole('button', { name: 'Speichern', exact: true });
  await button.click();
  await e(button).toBeDisabled();
  await e(page.getByText(/Entwurf gespeichert/)).toBeVisible();
  await rank.fill('1.5');
  await e(rank).toHaveAttribute('aria-invalid', 'true');
  await button.click();
  await e(page.getByText(/Position im Katalog ·/).first()).toBeVisible();
  assert.equal((await read()).draft.rank, 7);
  await rank.fill('7');
  page.on('dialog', (d) => d.accept());
  console.log('V1 catalogue repair, invalid edit, saved rank');
  const medium = await upload('#144'),
    src = await upload('#300');
  const title = trans('Karte', 'Card');
  const card = {
    id: 'manual',
    title,
    image: { src: privateUrl(medium.file), alt: title },
    href: 'https://example.test/'
  };
  const grid = { id: 'cards', title, type: 'cardGrid', list: [card] };
  const manual = await transaction(async (c) => {
    const p = await identity(c, 'page', 'cards', {
      title,
      description: title,
      template: 'standard',
      pageSpec: 1,
      position: { slug: trans('karten', 'cards') },
      sections: [grid]
    });
    await reindex(c, p);
    return p;
  });

  const dynamic = { ...grid, modelQuery: { name: 'overview', limit: 2, order: 'rank' } };

  const hidden = await save(manual, { sections: [dynamic] });
  const media = structuredClone(a.draft.media);
  Object.assign(media[0], { src: privateUrl(src.file), small: media[0].src });
  const modified = await save(await read(), {
    media,
    poster: privateUrl(src.file),
    related: [],
    query: { name: 'overview', limit: 1, order: 'rank' }
  });
  await live(hidden, modified);
  await transaction((c) => reindex(c));
  assert.ok(
    (await transaction((c) => mediumDetails(c, medium.id))).uses.some(
      (x) => x.id === hidden.id && x.stage === 'Entwurf'
    )
  );
  assert.equal(await status(medium.file), 404);
  await dom(1);
  const fresh = await upload('#320', src.id);
  const info = await transaction((c) => mediumDetails(c, src.id));
  const picks = info.uses
    .filter(
      (x) =>
        x.id === a.id &&
        x.locale === 'de' &&
        x.stage === 'Entwurf' &&
        ['/media/0/src', '/poster'].includes(x.pointer)
    )
    .map(({ id, version, pointer, locale, file, locator }) => ({
      id,
      version,
      pointer,
      locale,
      file,
      locator
    }));
  assert.equal(picks.length, 2);
  const result = await commandFor({
    id: src.id,
    version: info.version,
    generation: info.generation,
    action: 'replace',
    file: fresh.file,
    review: true,
    picks
  });
  assert.ok(result.candidate);
  const after = await read();
  domainSchema.parse(after.draft);
  assert.deepEqual(after.draft.media[0].alt, media[0].alt);
  assert.equal(after.draft.media[0].src, privateUrl(fresh.file));
  assert.equal(after.draft.poster, privateUrl(fresh.file));
  for (const k of ['small', 'thumbnail']) assert.ok(!after.draft.media[0][k]);
  const check = (m: Fields) => {
    assert.ok(m.media[0].src.endsWith(fresh.file));
    assert.ok(m.base.fallbackImage.endsWith(fresh.file));
    assert.ok(!String(m.media[0].small).includes(src.file));
  };
  const outputs = (await transaction((c) => preview(c, result.candidate!))).outputs.filter(
    (x) => x.document_id === a.id
  );
  assert.equal(outputs.length, 2);
  for (const row of outputs) check(row.payload.model);
  assert.equal(await status(fresh.file), 404);
  await transaction((c) => activate(c, result.candidate!));
  for (const l of ['de', 'en']) {
    const m = await api(l);
    check({ media: m.element.media.slice(1), base: { fallbackImage: m.image } });
  }
  assert.equal(await status(fresh.file), 200);
  console.log('V3 one language, shared gallery and poster, bilingual preview and live');
  const retained = (await read(hidden.id)).draft.sections[0];
  delete retained.modelQuery;
  assert.deepEqual(retained.list, [card]);
  const exclude = others.map(({ id }) => ({ _key: crypto.randomUUID(), id }));
  await live(
    await save(hidden, { sections: [retained] }),
    await save(after, { query: { ...after.draft.query, exclude } })
  );
  assert.equal(await status(medium.file), 200);
  await dom(0);
  console.log('V2 reindex, private and restored, V4 manual, automatic, empty and DOM');
  await transaction(async (c) => rollback(c, initial.release_id, (await state(c)).generation));
  assert.deepEqual(await api(), old);
  await dom(1);
  assert.equal(await status(fresh.file), 200); // Previously released URLs remain valid.
  console.log('Rollback verified');
} finally {
  await close();
  await browser.close();
  await db.end();
}
