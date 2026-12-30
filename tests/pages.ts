import assert from 'node:assert/strict';
import { transaction, db } from '../src/lib/server/db.ts';
import { edit, outline } from '../src/lib/server/structure.ts';
import { trans, type Fields } from '../src/lib/content.ts';
import { state } from '../src/lib/server/publication.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
try {
  await transaction(async (c) => {
    const error = Error('rollback tests');
    const info = async (id: string) => outline(c, new URLSearchParams({ id })) as Promise<Fields>;
    const tree = async () => outline(c, new URLSearchParams()) as Promise<Fields>;
    const start = await tree();
    const pilot = start.rows.find((x: Fields) => x.template === 'standard');
    const main = start.rows.find((x: Fields) => x.area === 'main');
    assert.ok(pilot && main);
    const q = async (action: string, x: Fields, extra: Fields = {}) =>
      edit(c, { action, id: x.id, version: x.version, ...extra }) as Promise<Fields>;
    async function reject(fn: () => Promise<unknown>, pattern: RegExp) {
      await c.query('SAVEPOINT negative');
      await assert.rejects(fn, pattern);
      await c.query('ROLLBACK TO negative');
    }
    const create = () => q('create', {}, { parent: pilot.id });
    const blank = await create(),
      x = await create();
    const { draft } = await info(x.id);
    draft.title = trans('Öl & Wasser', 'Oil and Water');
    draft.description = trans('Test', 'Sample');
    draft.sections = [
      {
        type: 'richText',
        id: 'intro',
        title: draft.title,
        blocks: [{ type: 'paragraph', text: draft.description }]
      }
    ];
    const row = await q('save', x, { draft });
    await reject(() => q('save', x, { draft }), /Versionskonflikt/);
    const saved = (await info(row.id)).draft;
    assert.deepEqual(saved.position.slug, trans('oel-wasser', 'oil-and-water'));
    const dup = await q('duplicate', row);
    assert.notEqual(dup.id, row.id);
    assert.notDeepEqual((await info(dup.id)).draft.position.slug, saved.position.slug);
    await reject(
      () => q('save', row, { draft: { ...saved, position: { ...saved.position, parentId: row.id } } }),
      /Zyklus/
    );
    await reject(
      () => q('save', row, { draft: { ...saved, position: { ...saved.position, home: true } } }),
      /Startseite/
    );
    await reject(() => q('archive', pilot), /zurücknehmen/);
    const show = async (selection: Fields[]) =>
      q('prepare', {}, { selection: selection.map(({ id, version }) => ({ id, version })) });
    const proof = await show([row]);
    const archive = await q('archive', row);
    await reject(() => q('activate', {}, proof), /inzwischen/);
    assert.equal((await q('restore', archive)).id, row.id);
    const order = [dup, blank, { ...row, version: 4 }];
    await q('sort', dup, { order });
    await reject(() => q('sort', dup, { order }), /Versionskonflikt/);
    const footer = start.rows.find((x: Fields) => x.area === 'footer');
    const foot = (await info(footer.id)).draft;
    const social = foot.items.find((x: Fields) => x.social);
    assert.ok(social && typeof social.href === 'string');
    social.label = trans('Extern', 'External');
    social.href = 'https://example.invalid/social';
    const footerSave = await q('save', footer, { draft: foot });
    await reject(() => q('save', footer, { draft: foot }), /Versionskonflikt/);
    const result = await show([footerSave]);
    assert.ok(
      result.changes.some(
        (x: Fields) => x.id === footer.id && x.fields.some((f: Fields) => f.after === social.href)
      )
    );
    const menu = (await info(main.id)).draft;
    const e = {
      id: crypto.randomUUID(),
      label: trans(),
      href: { type: 'internal', targetId: pilot.id }
    };
    menu.items.push(e);
    const next = await q('save', main, { draft: menu });
    await reject(() => q('save', main, { draft: menu }), /Versionskonflikt/);
    const ready = await show([next]);
    assert.ok(
      ready.changes.some((x: Fields) => x.fields.some((f: Fields) => f.after === pilot.title[x.lang]))
    );
    menu.items.push(e);
    await reject(() => q('save', next, { draft: menu }), /Doppelter/);
    menu.items.pop();
    menu.items.at(-1).icon = 'unknown-symbol';
    await reject(() => q('save', next, { draft: menu }), /Symbol/);
    menu.items.at(-1).icon = 'anchor';
    menu.items.at(-1).hidden = true;
    const hidden = await q('save', next, { draft: menu });
    const check = await show([hidden]);
    assert.ok(
      !check.changes.some(
        (x: Fields) => x.id === main.id && x.fields.some((f: Fields) => f.after === e.id)
      )
    );
    await reject(() => q('activate', {}, ready), /inzwischen/);
    assert.equal((await state(c)).generation, start.generation);
    console.log('PASS page lifecycle, stale versions, ordering, menus and independent release');
    await c.query(
      `INSERT INTO content_items(kind,origin,source_key,version,format,draft)
      SELECT 'page','page','sample-'||n,1,2,jsonb_build_object('pageSpec',1,'template','standard',
      'position',jsonb_build_object('parentId',$1::text,'slug',jsonb_build_object('de','probe-'||n,'en','sample-'||n)),
      'title',jsonb_build_object('de','Probe '||n,'en','Sample '||n),
      'sections',jsonb_build_array(jsonb_build_object('type','richText','id','part','body',repeat('sentinel',1024))))
      FROM generate_series(1,1000) n`,
      [pilot.id]
    );
    const now = performance.now(),
      many = await tree(),
      elapsed = performance.now() - now;
    const compact = JSON.stringify(many);
    assert.ok(!compact.includes('sentinel') && !compact.includes('/private/'));
    const target = many.rows.find((r: Fields) => r.source_key === 'sample-843');
    const then = performance.now();
    const found = await outline(c, new URLSearchParams({ url: '/de/' + target.path.de }));
    assert.ok('href' in found && typeof found.href !== 'string' && found.href.targetId === target.id);
    console.log(
      'Tree',
      many.rows.length,
      'targets',
      Buffer.byteLength(compact),
      'bytes',
      Math.round(elapsed),
      'ms, URL lookup',
      Math.round(performance.now() - then),
      'ms'
    );
    throw error;
  });
} catch (e) {
  if (!(e instanceof Error && e.message === 'rollback tests')) throw e;
} finally {
  await db.end();
}
