// Synthetic probes for 62155e6. Use only a fresh DB via scripts/isolated.ts.
import { collect } from '../src/lib/server/projection.ts';
import { referenceIndex, type Item } from '../src/lib/server/records.ts';
import { selectModels } from '../src/lib/model-query.ts';
import { domainSchema, row } from '../src/lib/domain.ts';
import { digest } from '../src/lib/server/records.ts';
import sharp from 'sharp';
import { browse, receive, commandFor, detail as mediumDetails } from '../src/lib/server/library.ts';
import { reindex } from '../src/lib/server/publication.ts';
import { change } from '../src/lib/server/records.ts';
import { privateUrl } from '../src/lib/content.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { db, reader, transaction, checkConfig, database, verifyTarget } from '../src/lib/server/db.ts';
import { trans, type Fields } from '../src/lib/content.ts';
import { catalogue, writeDomain } from '../src/lib/server/domain-edit.ts';
import { identity } from '../src/lib/server/records.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'test');
assert.match(database, /^studio_test_[a-f0-9]{12}$/);
checkConfig();
try {
  await transaction(async (c) => {
    await verifyTarget(c);
    assert.equal((await c.query("SELECT to_regclass('documents') t")).rows[0].t, null);
  });
  execFileSync(process.execPath, ['scripts/migrate.ts'], { stdio: 'inherit' });
  await transaction((c) =>
    identity(c, 'catalog', 'brick-design', {
      id: 'brick-design',
      slugs: trans('steine', 'brick-design'),
      aliases: [],
      anchors: []
    })
  );
  await test('V4 · links to #more-designs work with a nonempty automatic recommendation', () => {
    const page = (i: number, slug: string): Item => ({
      id: '00000000-0000-7000-8000-' + String(i).padStart(12, '0'),
      origin: 'page',
      version: 1,
      kind: 'page',
      source_key: slug,
      format: 2,
      draft: {
        pageSpec: 1,
        title: trans(slug, slug),
        position: { slug: trans(slug, slug) },
        template: 'standard',
        sections: []
      }
    });
    const source = page(1, 'info'),
      a = page(2, 'first'),
      b = page(3, 'second');
    for (const x of [a, b])
      Object.assign(x.draft, {
        template: 'model',
        domain: 'model',
        rank: x === a ? 0 : 1,
        domainSpec: 1
      });
    source.draft.sections = [
      {
        type: 'richText',
        id: 'intro',
        title: trans('Mehr', 'More'),
        blocks: [
          {
            type: 'paragraph',
            text: [
              {
                type: 'link',
                text: 'Link',
                href: { type: 'internal', targetId: a.id, anchor: 'more-designs' }
              }
            ]
          }
        ]
      }
    ];
    const items = [source, a, b];
    const check = () =>
      collect(items, referenceIndex(items, []), new Map(), [source])[0].read.map((r) =>
        r.edges.map((e) => e.issue ?? e.target)
      );
    const expected = [[a.id], [a.id]];
    a.draft.related = [row(b.id)];
    assert.deepEqual(check(), expected);
    a.draft.related = [];
    const pool = [a, b].map((x) => ({ id: x.id, ...x.draft }));
    a.draft.query = { name: 'overview', limit: 1, order: 'rank' };
    assert.deepEqual(
      selectModels(pool, 'de', a.draft.query, pool[0]).map((x) => x.id),
      [b.id]
    );
    assert.deepEqual(check(), expected);
  });
  await test('V2 · a manual card image retained in the draft is not unused', async () => {
    const form = new FormData();
    form.set('retry', crypto.randomUUID());
    const raw = await sharp({ create: { width: 12, height: 10, channels: 3, background: '#468' } })
      .png()
      .toBuffer();
    form.set('file', new File([new Uint8Array(raw)], 'hidden.png', { type: 'image/png' }));
    const medium = await receive(form);
    const unused = async () =>
      (await browse(new URLSearchParams({ usage: 'unused' }))).rows.some((x) => x.id === medium.id);
    assert.ok(await unused());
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
    assert.equal(await unused(), false);
    const dynamic = { ...grid, modelQuery: { name: 'overview', limit: 2, order: 'rank' } };
    await transaction(async (c) => {
      const p = await change(c, manual, { ...manual.draft, sections: [dynamic] });
      await reindex(c, p);
    });
    const data = await db.query('SELECT draft FROM content_items WHERE id=$1', [manual.id]);
    assert.deepEqual(data.rows[0].draft.sections[0].list, [card]);
    assert.equal(await unused(), false);
  });

  const run = (args: Fields) => transaction((c) => writeDomain(c, { generation: '0', ...args }));
  await test('V3 · replacing both language uses of a model gallery image must preserve its schema', async () => {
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
    const original = await upload('#620'),
      poster = await upload('#427');
    const t = trans('Bild', 'Image'),
      key = crypto.randomUUID();
    const ref = await run({ action: 'create', family: 'model' });
    const read = async () =>
      (await transaction((c) => catalogue(c, new URLSearchParams({ id: ref.id })))) as Fields;
    const d = (await read()).draft;
    Object.assign(d, {
      title: t,
      description: t,
      designerId: '00000000-0000-7000-8000-000000000022',
      kitId: '00000000-0000-7000-8000-000000000023',
      poster: privateUrl(poster.file),
      media: [
        {
          id: 'sample',
          _key: key,
          kind: 'image',
          fit: 'contain',
          label: t,
          alt: t,
          src: privateUrl(original.file)
        }
      ]
    });
    d.story.headline = t;
    d.story.included.image = { src: d.poster, alt: t };
    await run({ ...ref, action: 'save', draft: d });
    const before = (await read()).draft;
    domainSchema.parse(before);
    const fresh = await upload('#654', original.id);
    const info = await transaction((c) => mediumDetails(c, original.id));
    const picks = info.uses
      .filter((u) => u.stage === 'Entwurf' && u.id === ref.id && u.pointer === '/media/0/src')
      .map((u) => ({
        id: u.id,
        version: u.version,
        pointer: u.pointer,
        file: u.file,
        locale: u.locale,
        // A draft-only document may have no live row in detail(). Use the same stable path as locate().
        locator: u.locator ?? digest(['media', '@' + key, 'src'])
      }));
    assert.deepEqual(picks.map((x) => x.locale).sort(), ['de', 'en']);
    await commandFor({
      id: original.id,
      version: info.version,
      generation: info.generation,
      action: 'replace',
      file: fresh.file,
      review: false,
      picks
    });
    const after = (await read()).draft;
    assert.equal(after.media[0].src, privateUrl(fresh.file));
    domainSchema.parse(after);
    assert.deepEqual(after.media[0].alt, t);
    assert.equal(after.poster, before.poster);
  });
  const model = await run({ action: 'create', family: 'model' });
  const detail = async () =>
    (await transaction((c) => catalogue(c, new URLSearchParams({ id: model.id })))) as Fields;
  const list = async () => (await transaction((c) => catalogue(c, new URLSearchParams()))) as Fields;
  await test('V1 · fractional rank must not break the collections list', async () => {
    const initial = await detail();
    const saved = await run({
      ...model,
      action: 'save',
      draft: { ...initial.draft, rank: 7, title: trans('Auto', 'Car') }
    });
    const before = await detail();
    assert.equal(before.draft.rank, 7);
    assert.ok((await list()).rows.some((x: Fields) => x.id === model.id));
    try {
      await run({ ...saved, action: 'save', draft: { ...before.draft, rank: 1.5 } });
    } catch (error) {
      assert.match(String(error), /rank|position|katalog|ganze zahl/i);
    }
    const after = await detail();
    const found = (await list()).rows.find((x: Fields) => x.id === model.id);
    assert.ok(found);
    assert.equal(after.draft.rank, 7);
  });
} finally {
  await Promise.all([db.end(), reader.end()]);
}
