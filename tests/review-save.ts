import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { edit, outline } from '../src/lib/server/structure.ts';
import sharp from 'sharp';
import { db, reader, transaction, checkConfig, database, verifyTarget } from '../src/lib/server/db.ts';
import { activate, prepare } from '../src/lib/server/publication.ts';
import { identity, type Item } from '../src/lib/server/records.ts';
import { trans, privateUrl, type Fields } from '../src/lib/content.ts';
import { receive, commandFor, detail } from '../src/lib/server/library.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'test');
assert.match(database, /^studio_test_[a-f0-9]{12}$/);
checkConfig();
const sql = async (q: string, values: unknown[] = []) => (await db.query(q, values)).rows;
const fresh = await db.connect();
try {
  await verifyTarget(fresh);
  assert.equal(
    (await fresh.query("SELECT to_regclass('documents') t")).rows[0].t,
    null,
    'The regression suite requires an empty disposable test database.'
  );
} finally {
  fresh.release();
}
type Ref = Pick<Item, 'id' | 'version'>;
const release = async (...docs: Ref[]) =>
  transaction(async (c) => {
    const r = await prepare(
      c,
      docs.map(({ id, version }) => ({ id, version }))
    );
    await activate(c, r);
    return r;
  });
const draft = async (x: Ref): Promise<Fields> =>
  (await sql('SELECT draft FROM content_items WHERE id=$1', [x.id]))[0].draft;
const save = async (x: Ref, body: Fields) =>
  transaction((c) =>
    edit(c, { action: 'save', id: x.id, version: x.version, draft: body, recalculate: false })
  ) as Promise<Ref>;
const active = async (x: Ref) =>
  (
    await sql(
      'SELECT o.locale,o.payload FROM release_outputs o JOIN activations a USING(release_id) JOIN active_release p USING(generation) WHERE o.document_id=$1 ORDER BY o.locale',
      [x.id]
    )
  ).map((row) => row.payload);
const text = () => [
  {
    id: 'intro',
    type: 'richText',
    title: trans('Titel', 'Title'),
    blocks: [{ type: 'paragraph', text: trans('Fahre zur See', 'Go sailing') }]
  }
];
const upload = async (background: string) => {
  const buf = await sharp({ create: { width: 96, height: 72, channels: 3, background } })
    .png()
    .toBuffer();
  const form = new FormData();
  form.set('retry', randomUUID());
  form.set('file', new File([new Uint8Array(buf)], 'probe.png'));
  return receive(form);
};
try {
  execFileSync(process.execPath, ['scripts/migrate.ts']);
  const home = await transaction((c) =>
    identity(c, 'catalog', 'home', {
      pageSpec: 1,
      basis: { id: 'home', slugs: trans(), aliases: [], anchors: [] },
      template: 'existing',
      title: trans('Start', 'Home'),
      description: trans('Beginn', 'Start'),
      position: { home: true, slug: trans() },
      sections: []
    })
  );
  await release(home);
  const page = (key: string, slug = key, parent = home.id, sections: Fields[] = text()) =>
    transaction((c) =>
      identity(c, 'page', key, {
        pageSpec: 1,
        template: 'standard',
        position: { parentId: parent, slug: trans(slug, slug) },
        searchable: true,
        indexable: true,
        sitemap: true,
        title: trans('Seite ' + key, 'Page ' + key),
        description: trans('Beispiel', 'Sample'),
        sections
      })
    );

  await test('Markdown, anchors and both languages survive save and activation', async () => {
    const q = await page('saved'),
      d = await draft(q);
    const url = 'https://bergjohann.com/de/saved?a=x&a=y#intro';
    d.position.slug.en = 'rendered';
    d.sections[0].aliases = ['old'];
    delete d.sections[0].blocks;
    d.sections[0].body = trans(
      '[' + 'Text](' + url + ')',
      url + ' <' + url + '> ~~~ `' + url + '` https://example.test/ok'
    );
    d.sections[0].format = 'markdown';
    const next = await save(q, d);
    const picker = (await transaction((c) => outline(c, new URLSearchParams()))) as Fields;
    assert.ok(picker.rows.find((r: Fields) => r.id === q.id).anchors.includes('old'));
    await release(next);
    const en = (await active(q))[1].sections[0].body;
    assert.equal(en.split('/en/rendered').length, 3);
    assert.ok(
      en.includes('a=x&a=y#intro') &&
        en.includes('`' + url + '`') &&
        en.includes('https://example.test/ok')
    );
    const bad = await draft(next);
    bad.sections[0].body.en = 'https://bergjohann.com/en/missing';
    await assert.rejects(async () => release(await save(next, bad)), /missing/);
  });
  await test('Grid transfer, copy, explicit refresh and changed medium', async () => {
    const image = await upload('#753');
    const defaults = async (de: string, en: string) => {
      const i = await transaction((c) => detail(c, image.id));
      await commandFor({
        id: image.id,
        version: i.version,
        action: 'save',
        meta: { ...i.meta, alt: trans(de, en) }
      });
    };
    await defaults('Vorher', 'Original');
    const entry = await page('gallery', 'gallery', home.id, [
      {
        id: 'first',
        type: 'image',
        title: trans('Bild', 'Picture'),
        image: { src: privateUrl(image.file), alt: trans() }
      }
    ]);
    await release(entry);
    const alts = async () => (await active(entry)).map((p) => p.sections[0].image.alt);
    const before = await alts();
    assert.deepEqual(before, ['Vorher', 'Original']);
    await defaults('Nachher', 'Modified');
    const next = await draft(entry);
    next.sections[0].aliases = ['first'];
    next.sections[0].id = 'second';
    const renamed = await save(entry, next);
    await release(renamed);
    assert.deepEqual(await alts(), before);
    const into = await draft(entry);
    const heading = (id: string) => ({ id, type: 'heading', title: trans('Teil', 'Part') });
    into.sections = [
      {
        type: 'grid',
        id: 'g',
        title: trans('Raster', 'Grid'),
        blocks: [
          { id: 'a', sections: [heading('a1'), into.sections[0]] },
          { id: 'b', sections: [heading('b1')] }
        ]
      }
    ];
    const moved1 = await save(renamed, into);
    await release(moved1);
    const after = await draft(entry);
    const [a, b] = after.sections[0].blocks;
    b.sections.push(a.sections.pop());
    const moved2 = await save(moved1, after);
    await release(moved2);
    assert.deepEqual(
      (await active(entry)).map((p) => p.sections[0].blocks[1].sections[1].image.alt),
      before
    );
    const more = await draft(entry);
    more.sections = [more.sections[0].blocks[1].sections[1]];
    const fresh = structuredClone(more.sections[0]);
    fresh.id = 'third';
    delete fresh.aliases;
    delete fresh._key;
    more.sections.unshift(fresh);
    const moved = await save(moved2, more);
    await release(moved);
    assert.deepEqual(
      (await active(entry)).map((p) => p.sections[1].image.alt),
      before
    );
    await defaults('Aktuell', 'Latest');
    const chosen = await draft(entry);
    chosen.sections[1].image.altRefresh = randomUUID();
    const picked = await save(moved, chosen);
    await release(picked);
    assert.deepEqual(
      (await active(entry)).map((p) => p.sections.map((s: Fields) => s.image.alt)),
      [
        ['Nachher', 'Aktuell'],
        ['Modified', 'Latest']
      ]
    );
    const replacement = await upload('#382');
    const info = await transaction((c) => detail(c, replacement.id));
    await commandFor({
      id: replacement.id,
      version: info.version,
      action: 'save',
      meta: { ...info.meta, alt: trans('Ersatz', 'Replacement') }
    });
    const last = await draft(entry);
    last.sections[1].image.src = privateUrl(replacement.file);
    await release(await save(picked, last));
    assert.deepEqual(
      (await active(entry)).map((p) => p.sections[1].image.alt),
      ['Ersatz', 'Replacement']
    );
  });
} finally {
  await Promise.all([db.end(), reader.end()]);
}
