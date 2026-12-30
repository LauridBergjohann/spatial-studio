import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { db, reader, transaction, checkConfig } from '../src/lib/server/db.ts';
import { slugFor, problem, parseLink, move, href, validatePath, blogPaths } from '../src/lib/routes.ts';
import {
  activate,
  prepare,
  rollback,
  preview,
  registerFiles,
  saveBlog,
  state,
  reindex,
  type Options
} from '../src/lib/server/publication.ts';
import {
  canonicalLinks,
  referenceIndex,
  draftLookup,
  identity,
  change,
  freeze,
  lookup,
  type Item,
  type Kind
} from '../src/lib/server/records.ts';
import { trans, privateUrl, type Fields } from '../src/lib/content.ts';
import { storeImage } from '../src/lib/server/media.ts';
import sharp from 'sharp';

assert.equal(process.env.STUDIO_INSTANCE, 'test');
checkConfig();
const sql = async (q: string, args: unknown[] = []) => (await db.query(q, args)).rows;
const one = async (q: string, args: unknown[] = []) => (await sql(q, args))[0];
const active = () => transaction(state);
const include = async (items: Item[], extra: Options = {}) =>
  transaction((c) =>
    prepare(
      c,
      items.map(({ id, version }) => ({ id, version })),
      extra
    )
  );
const commit = (id: string) => transaction((c) => activate(c, id));
const release = async (...items: Item[]) => {
  const r = await include(items);
  await commit(r);
  return r;
};
const make = (kind: Kind, key: string, draft: Fields) =>
  transaction((c) => identity(c, kind, key, draft));
const update = (d: Item, draft: Fields) => transaction((c) => change(c, d, draft));
const page = (key: string, de = key, en = de, sections: Fields[] = [], parentId?: string) =>
  make('page', key, {
    position: { slug: trans(de, en), parentId, home: !de },
    title: trans(key, key),
    sections
  });
const get = async (r: string, d: Item, l = 'de') =>
  (
    await one(
      'SELECT payload FROM release_outputs WHERE release_id=$1 AND document_id=$2 AND locale=$3',
      [r, d.id, l]
    )
  ).payload;
const url = async (r: string, d: Item, l = 'de') =>
  (
    await one('SELECT path FROM release_routes WHERE release_id=$1 AND document_id=$2 AND locale=$3', [
      r,
      d.id,
      l
    ])
  )?.path;
const addr = (s: string) => ({ type: 'internal', targetId: s });
const readerLink = async (d: Item) =>
  (await one("SELECT path FROM route_claims WHERE namespace='go' AND document_id=$1", [d.id]))?.path;
const fail = async (p: Promise<unknown>, pattern: RegExp) => {
  await assert.rejects(p, pattern);
};
async function media(name: string, attrs: Fields = {}, existing?: string) {
  const file = await transaction(async (c) => {
    const raw = await sharp({ create: { width: 24, height: 18, channels: 3, background: '#557755' } })
      .png()
      .toBuffer();
    const a = await storeImage(raw, name + '.png', c);
    const id = existing ?? (await identity(c, 'media', name, { fileId: a.id, ...attrs })).id;
    await c.query('UPDATE assets SET media_id=$1 WHERE id=$2', [id, a.id]);
    return { fileId: a.id, mediaId: id };
  });
  return file;
}
try {
  execFileSync(process.execPath, ['scripts/migrate.ts'], { stdio: 'inherit' });
  execFileSync(process.execPath, ['scripts/import.ts'], { stdio: 'inherit' });
  await db.query('SELECT uuidv7()');
  await assert.rejects(reader.query('SELECT * FROM content_items'), { code: '42501' });
  for (const [text, expected] of [
    ['Über mich', 'ueber-mich'],
    ['Veröffentlichungen', 'veroeffentlichungen'],
    ['Spatial Elements & Page Sections', 'spatial-elements-page-sections'],
    ['Straße', 'strasse']
  ])
    assert.equal(slugFor(text), expected);
  for (const p of [
    '',
    'de/en',
    'go/x',
    'abc%2Fef',
    '../a',
    'a//b',
    'suche',
    'search',
    'api',
    'media',
    'blog/feed.xml',
    'sitemap.xml',
    'a'.repeat(181)
  ])
    assert.throws(() => validatePath(p));
  assert.ok(problem(slugFor('///')));
  const home = await page('root', '', ''),
    parent = await page('boats', 'boote', 'boats', [], home.id);
  assert.equal((await make('page', 'boats', {})).id, parent.id);
  assert.match(parent.id, /^[a-f0-9-]{14}7/);
  const menu = await make('menu', 'nav', { items: [{ href: addr(parent.id) }] });
  const a = await release(home, parent, menu);
  assert.equal(await url(a, home), '');
  const child = await page('dinghy', 'jolle', 'dinghy', [], parent.id);
  const nav = await update(menu, { items: [...menu.draft.items, { href: addr(child.id) }] });
  await fail(include([nav]), /dinghy|nav/);
  const b = await release(nav, child);
  assert.equal(await url(b, child), 'boote/jolle');
  assert.equal((await get(b, nav, 'en')).items[1].href, '/en/boats/dinghy');
  const grand = await page('below', 'detail', 'detail', [], child.id);
  const next = await update(nav, { items: [...nav.draft.items].reverse() });
  const g = await release(next, grand);
  assert.equal(await url(g, child), 'boote/jolle');
  const moved = await update(child, {
    ...child.draft,
    position: move(child.draft.position, home.id, trans('boote/jolle', 'boats/dinghy'))
  });
  const stable = await release(moved);
  assert.equal(await url(stable, moved), 'boote/jolle');
  const recalc = await update(moved, {
    ...moved.draft,
    position: move(moved.draft.position, home.id, undefined, true)
  });
  const candidate = await include([recalc]);
  const diff = await transaction((c) => preview(c, candidate));
  assert.equal(diff.differences.length, 4);
  assert.ok(diff.differences.some((d) => d.incoming?.length));
  await commit(candidate);
  assert.equal(await url(candidate, grand), 'jolle/detail');
  const cycle = await update(parent, {
    ...parent.draft,
    position: { ...parent.draft.position, parentId: parent.id }
  });
  await fail(include([cycle]), /Zyklus/);
  console.log('05 identity, menu, parent move, subtree diff');
  const pubs = await page('publications', 'schriften', 'papers');
  const photo = await media('paper'),
    custom = await media('custom');
  const anchor = 'publication-ix-2013-08-leap-motion';
  const block = { id: anchor, type: 'publication', preview: photo };
  const pub = await update(pubs, {
    ...pubs.draft,
    sections: [{ id: 'row', type: 'grid', blocks: [{ sections: [block] }] }]
  });
  const link = {
    pageId: 'publications',
    sectionId: anchor,
    query: [
      ['tag', 't3'],
      ['tag', 'studio']
    ]
  };
  const career = await page('career', 'weg', 'career', [
    {
      id: 'text',
      type: 'richText',
      blocks: [{ text: [{ type: 'link', text: 'Sprung nach vorn', href: link }] }]
    },
    {
      id: 'jobs',
      type: 'timeline',
      categories: [{ events: [{ action: { href: { target: pub.id, anchor } } }] }]
    }
  ]);
  const start = await release(pub, career);
  assert.equal(
    (await get(start, career, 'en')).sections[0].blocks[0].text[0].href,
    '/en/papers?tag=t3&tag=studio#' + anchor
  );
  const uses = (r: string, id: string) =>
    sql('SELECT pointer FROM release_files WHERE release_id=$1 AND file_id=$2', [r, id]);
  assert.equal((await uses(start, photo.fileId)).length, 4);
  const where = await sql(
    "select pointer from content_refs where target_id=$1 and locale='de' and revision_id IS NOT NULL",
    [pub.id]
  );
  assert.equal(where.length, 2);
  const customCV = structuredClone(career.draft);
  customCV.sections[1].categories[0].events[0].media = custom;
  const override = await update(career, customCV);
  const renamed = await update(pub, {
    ...pub.draft,
    position: { slug: trans('buch', 'book') },
    sections: [{ type: 'grid', id: 'second', blocks: [{ sections: [block] }] }]
  });
  const second = await release(override, renamed);
  assert.equal((await uses(second, photo.fileId)).length, 2);
  assert.equal((await uses(second, custom.fileId)).length, 2);
  const third = await release(override);
  const links = () =>
    sql(
      'SELECT source_version,revision_id,locale,pointer,target_id,anchor,issue FROM content_refs WHERE source_id=$1 AND revision_id IS NOT NULL ORDER BY revision_id,locale,pointer',
      [career.id]
    );
  const history = await links();
  assert.equal(history.length, 10); // two bilingual links per revision and one explicit image
  const missing = await update(renamed, { ...renamed.draft, sections: [] });
  await fail(include([missing]), /blocks.*events/);
  const bad = await make('page', 'unfinished', { position: {}, sections: [{ type: 'grid' }] });
  for (let round = 0; round < 2; round++) {
    await transaction((c) => reindex(c));
    assert.deepEqual(await links(), history);
    assert.equal(
      (
        await sql(
          'SELECT * FROM content_refs WHERE source_id=$1 AND revision_id IS NULL AND issue IS NOT NULL',
          [career.id]
        )
      ).length,
      4
    );
    assert.equal((await uses(start, photo.fileId)).length, 4);
    for (const id of [second, third]) {
      assert.equal((await uses(id, custom.fileId)).length, 2);
      assert.equal((await uses(id, photo.fileId)).length, 2);
    }
    assert.equal((await active()).release_id, third);
  }
  console.log('04 typed references, inherited previews and precise diagnostics');
  const m = await media('shared'),
    dark = await media('dark'),
    replacement = await media('replacement', {}, m.mediaId);
  const compare = await page('compare', 'bild', 'image', [
    { id: 'title', type: 'image', light: m, dark },
    { id: 'before', type: 'comparison', a: m, b: dark }
  ]);
  const other = await page('landing', 'start', 'landing', [{ id: 'cover', type: 'image', image: m }]);
  const first = await release(compare, other);
  const changed = structuredClone(compare.draft);
  changed.sections[0].light = replacement;
  const newer = await update(compare, changed);
  const now = await release(newer);
  assert.equal((await uses(first, m.fileId)).length, 6);
  assert.equal((await uses(now, m.fileId)).length, 4);
  assert.deepEqual(await get(first, other), await get(now, other));
  const invalid = structuredClone(changed);
  invalid.sections[0].light.mediaId = dark.mediaId;
  await fail(include([await update(newer, invalid)]), /falsch zugeordnet/);
  const embeds = await page('cycle');
  const recursive = await update(embeds, {
    ...embeds.draft,
    sections: [{ id: 'loop', type: 'embed', targetId: embeds.id }]
  });
  await fail(include([recursive]), /Einbettungszyklus/);
  console.log('03 media versions, two consumers, invalid pair and recursion');
  async function resource(group: string) {
    const files: Fields = {};
    for (const role of ['low', 'high', 'poster', 'assembly', 'inspection'])
      files[role] = await media(group + '-' + role, { group, role });
    return { files, group };
  }
  const res = await make('resource', 'van', await resource('v1'));
  const van = await make('object', 't3', { resourceId: res.id });
  const pose = (x: number) => ({ placements: [{ id: 'parking', x, scale: 1, objectId: van.id }] });
  const desk = await make('scene', 'desk', pose(3)),
    garage = await make('scene', 'garage', pose(4));
  const stage = (id: string) => [{ type: 'stage', id: 'view', sceneId: id }];
  const deskPage = await page('desk-page', 'tisch', 'desk', stage(desk.id)),
    workshop = await page('workshop', 'garage', 'garage', stage(garage.id));
  const v1 = await release(res, van, desk, garage, deskPage, workshop);
  const v2 = await release(await update(desk, pose(9)));
  assert.deepEqual(await get(v1, workshop), await get(v2, workshop));
  assert.notDeepEqual(await get(v1, deskPage), await get(v2, deskPage));
  const unknown = await update(res, { ...res.draft, profile: 'unsupported' });
  await fail(include([unknown]), /van · profile/);
  const partial = await update(unknown, { files: {}, group: 'v2' });
  await fail(include([partial]), /inspection/);
  const v3 = await release(await update(partial, await resource('v2')));
  for (const p of [deskPage, workshop]) assert.notDeepEqual(await get(v3, p), await get(v2, p));
  const before = await active();
  await transaction((c) => rollback(c, v1, before.generation));
  assert.equal((await active()).release_id, v1);
  console.log('06 scenes, model groups and previous combination');
  const oldKey = await readerLink(child);
  const rename = await update(recalc, { ...recalc.draft, position: { slug: trans('kahn', 'boat') } });
  const newPath = await release(rename);
  const renameAgain = await update(rename, {
    ...rename.draft,
    position: { slug: trans('kahn-zwei', 'boat-two') }
  });
  await release(renameAgain);
  assert.equal(await readerLink(child), oldKey);
  await fail(include([await page('thief', 'kahn', 'theft')]), /vergeben/);
  const unique = await page('unique');
  let attempt = 0;
  const privateCandidate = await include([unique], { key: () => (attempt++ ? 'AbCdEf_9-5' : oldKey) });
  assert.equal(await readerLink(unique), undefined);
  await commit(privateCandidate);
  assert.equal(await readerLink(unique), 'AbCdEf_9-5');
  const withdraw = await transaction((c) => prepare(c, [{ id: unique.id, version: 1, remove: true }]));
  await commit(withdraw);
  assert.equal(
    (
      await reader.query("select * from delivery_routes where namespace='go' and path=$1", [
        'AbCdEf_9-5'
      ])
    ).rowCount,
    0
  );
  await release(unique);
  assert.equal(await readerLink(unique), 'AbCdEf_9-5');
  const left = await page('left', 'boot', 'small-boat'),
    right = await page('right', 'schiff', 'boot');
  await release(left, right);
  assert.equal(
    (await reader.query("select * from delivery_routes where namespace='neutral' and path='boot'"))
      .rowCount,
    0
  );
  const index = lookup([left, right], await sql('SELECT * FROM route_claims'));
  assert.equal((parseLink('/go/' + oldKey, index, 'en', left.id) as any).targetId, child.id);
  console.log('07–09 changes, retired routes, case-sensitive keys, independent namespaces');
  const menuLess = await update(next, { items: [] });
  const ca = await include([menuLess]),
    cb = await include([unique]);
  const previous = await active();
  await commit(ca);
  await assert.rejects(
    transaction((c) => activate(c, cb)),
    /Veraltete/
  );
  const gen = (await active()).generation;
  await transaction((c) => rollback(c, previous.release_id, gen));
  await fail(commit(cb), /Veraltete/);
  const stale = await active();
  const [x, y] = await Promise.all([include([menuLess]), include([unique])]);
  const race = await Promise.allSettled([commit(x), commit(y)]);
  assert.equal(race.filter((q) => q.status === 'fulfilled').length, 1);
  assert.equal(Number((await active()).generation), Number(stale.generation) + 1);
  const abort = await include([unique]);
  const snapshot = await active();
  await fail(
    transaction((c) => activate(c, abort, true)),
    /interrupt/
  );
  assert.deepEqual(await active(), snapshot);
  await assert.rejects(db.query('DELETE FROM release_routes WHERE release_id=$1', [abort]), /Immutable/);
  await assert.rejects(
    db.query('UPDATE release_members SET kind=$1 WHERE release_id=$2', ['menu', abort]),
    /Immutable/
  );
  await assert.rejects(
    db.query("insert into release_claims values('neutral','hidden',$1,$2,'test')", [home.id, abort]),
    /Sealed/
  );
  const forged = await one(
    "insert into releases(base_generation,selection,catalog_hash,resolver) values (1,'{}','x','x') returning id"
  );
  const rid = (await one('select id from core_revisions where document_id=$1', [home.id])).id;
  for (const args of [
    [home.id, 'scene'],
    [other.id, 'page']
  ])
    await assert.rejects(
      db.query('insert into release_members values ($1,$2,$3,$4)', [forged.id, ...args, rid]),
      { code: '23503' }
    );
  await assert.rejects(
    db.query(
      "insert into content_refs(source_id,source_version,revision_id,locale,pointer,role,target_id) values($1,999,$2,'de','/x','test',$1)",
      [home.id, rid]
    ),
    { code: '23503' }
  );
  await assert.rejects(
    db.query("insert into activations values(999,$1,'test',now())", [forged.id]),
    /Not sealed/
  );
  await db.query('UPDATE assets SET blocked_at=now() WHERE id=$1', [m.fileId]);
  await fail(
    transaction((c) => rollback(c, first, snapshot.generation)),
    /gesperrt/
  );
  await db.query('UPDATE assets SET blocked_at=null WHERE id=$1', [m.fileId]);
  console.log('10–11 two sessions, rollback, stale generation, FK and seal checks');
  const post = await one('select * from documents');
  const clock = Date.now;
  const due = clock();
  const dated = { ...post.draft, publishedAt: new Date(due).toISOString() };
  await db.query('UPDATE documents SET draft=$1,version=2 WHERE id=$2', [dated, post.id]);
  const entry = await transaction((c) => saveBlog(c, dated, 2));
  // A slow database must not make the article due while its candidate is being built.
  try {
    Date.now = () => due - 1;
    await fail(include([entry]), /Zukunft/);
  } finally {
    Date.now = clock;
  }
  assert.equal((await reader.query('select * from delivery_posts')).rowCount, 0);
  await release(entry);
  assert.equal((await reader.query('select * from delivery_posts')).rowCount, 2);
  const draft = { ...dated, title: trans('Privat', 'Private'), extension: { nested: [1, 2] } };
  await db.query('UPDATE documents SET draft=$1,version=3 WHERE id=$2', [draft, post.id]);
  await transaction((c) => saveBlog(c, draft, 3));
  const newerRelease = await release(home);
  assert.notEqual((await get(newerRelease, entry)).title, 'Privat');
  assert.deepEqual((await one('SELECT draft FROM documents')).draft.extension, draft.extension);
  assert.equal((await one('SELECT count(*) n FROM document_revisions')).n, '1');
  console.log('01–02 due date, unpublished change, revision identity');
  const twin = (key: string) => page(key, 'doppel', 'duplicate', [{ id: 'landing', type: 'heading' }]);
  const t1 = await twin('first'),
    t2 = await twin('second');
  const raw = '/de/doppel?tag=1&tag=2#landing';
  const src = await page('referrer', 'quelle', 'source', [
    { type: 'richText', id: 'intro', blocks: [{ href: raw }] }
  ]);
  for (const order of [
    [t1, t2],
    [t2, t1]
  ])
    assert.equal(canonicalLinks({ href: raw }, src.id, referenceIndex(order, [])).href, raw);
  const twin2 = await update(t2, { ...t2.draft, title: trans('Neu', 'New') });
  await transaction((c) => reindex(c, src));
  const diags = await sql('SELECT issue FROM content_refs WHERE source_id=$1', [src.id]);
  assert.ok(
    diags.length === 2 && diags.every((d) => d.issue.includes(t1.id) && d.issue.includes(t2.id))
  );
  await fail(include([src, t1]), /Mehrdeutige/);
  assert.equal(
    (await one('SELECT draft FROM content_items WHERE id=$1', [src.id])).draft.sections[0].blocks[0]
      .href,
    raw
  );
  const fixed = structuredClone(src.draft);
  fixed.sections[0].blocks[0].href = {
    ...addr(twin2.id),
    query: [
      ['tag', '1'],
      ['tag', '2']
    ],
    anchor: 'landing'
  };
  const explicit = await update(src, fixed);
  const activated = await release(twin2, explicit);
  assert.equal((await get(activated, explicit)).sections[0].blocks[0].href, raw);
  const movedTwin = await update(twin2, {
    ...twin2.draft,
    position: { slug: trans('neuer-weg', 'new-path') }
  });
  await release(movedTwin);
  assert.equal(
    (await transaction(async (c) => canonicalLinks({ href: raw }, src.id, await draftLookup(c)))).href
      .targetId,
    twin2.id
  );
  console.log(
    'R1–R2 two rebuilds, immutable selections, ambiguous drafts, explicit and historical owner OK'
  );
} finally {
  await Promise.all([reader.end(), db.end()]);
}
