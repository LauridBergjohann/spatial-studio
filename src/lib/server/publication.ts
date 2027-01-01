import { localFiles } from './file-origin.ts';
import { previewOwner, bindProof } from './proof.ts';
import { verifyResource } from './profiles.ts';
import { isDeepStrictEqual } from 'node:util';
import { ContentError, mediaPattern, type Draft, type Fields } from '../content.ts';
import {
  digest,
  original,
  referenceIndex,
  freeze,
  identity,
  indexBatch,
  type Edge,
  requireValue,
  syncBlog,
  type Client,
  type Item
} from './records.ts';
import { verifyKits } from './kit-guard.ts';
import { verifyBytes } from './media.ts';
import { collect, project } from './projection.ts';
import type { AssetRow } from './posts.ts';
import type { Address } from '../routes.ts';

const resolver = 'studio-blog/4';
export type Selection = { id: string; version: number; remove?: boolean; revision?: string };
export type Options = {
  collectionEntry?: string;
  history?: Address[];
  initial?: boolean;
  key?: () => string;
  interrupt?: string;
};
export const state = async (c: Client) =>
  (await c.query('SELECT generation,release_id FROM active_release JOIN activations USING(generation)'))
    .rows[0] ?? { generation: '0', release_id: null };
const all = async (c: Client): Promise<Item[]> =>
  (await c.query('SELECT * FROM content_items ORDER BY id')).rows;
const files = async (c: Client): Promise<Map<string, AssetRow>> =>
  new Map((await c.query('SELECT * FROM assets')).rows.map((x) => [x.id, x]));
const prior = async (c: Client): Promise<Address[]> =>
  (await c.query('SELECT * FROM route_claims')).rows;
export const members = async (c: Client, release: string | null): Promise<Item[]> =>
  (
    await c.query(
      `SELECT d.*,r.version,r.snapshot draft,r.format,r.id revision_id
 FROM release_members m JOIN core_revisions r ON r.id=m.revision_id JOIN content_items d ON d.id=m.document_id WHERE release_id=$1`,
      [release]
    )
  ).rows;
export async function registerFiles(c: Client, seeds?: Record<string, { id: string; hash: string }>) {
  const rows = (await c.query('SELECT * FROM assets WHERE media_id IS NULL ORDER BY id FOR UPDATE'))
    .rows;
  for (const a of rows) {
    const medium = await identity(
      c,
      'media',
      a.id,
      { fileId: a.id, name: a.name, hash: a.digest },
      1,
      2,
      'media',
      seeds?.['media:' + a.id]
    );
    await freeze(c, medium);
    await c.query('UPDATE assets SET media_id=$1 WHERE id=$2', [medium.id, a.id]);
  }
}
import { registerVideos } from './videos.ts';
export async function reindex(c: Client, only?: Item) {
  const items = await all(c),
    assets = await files(c),
    claims = await prior(c);
  await registerVideos(c, only ? [only] : items);
  const drafts = referenceIndex(items, claims);
  const batch: { item: Item; refs: Edge[] }[] = [];
  const add = (item: Item, refs: Edge[]) => batch.push({ item, refs });
  for (const { item, read } of collect(items, drafts, assets, only ? [only] : items, true))
    add(
      item,
      read.flatMap((r) => [
        ...r.edges,
        ...r.files
          .filter((f) => f.role === 'preview' && f.pointer.endsWith('/href'))
          .map((f) => ({ ...f, locale: r.l }))
      ])
    );
  if (only) return indexBatch(c, batch);
  // A source edge describes the frozen source, never its inherited files. Reconstruct in
  // its first sealed selection. Effective usage for each selection lives in release_files.
  const seen = new Set<string>();
  let baseline: Item[] | undefined;
  let initialAliases: Address[] = [];
  const historical = new Map([...assets].map(([id, a]) => [id, { ...a, blocked_at: undefined }]));
  for (const r of (
    await c.query(`SELECT id,base_generation FROM releases r WHERE sealed_at IS NOT NULL
       ORDER BY (SELECT min(generation) FROM activations WHERE release_id=r.id) NULLS LAST,sealed_at,id`)
  ).rows) {
    const selection = await members(c, r.id);
    const sources = selection.filter((x) => !seen.has(x.revision_id!));
    if (!sources.length) continue;
    // Only commitments known at the candidate's base plus its own proposals.
    const aliases = (
      await c.query(
        `SELECT DISTINCT namespace,path,document_id FROM release_claims
      WHERE release_id=$1 OR release_id IN (SELECT release_id FROM activations WHERE generation <= $2)`,
        [r.id, r.base_generation]
      )
    ).rows;
    if (!baseline) {
      baseline = selection;
      initialAliases = aliases;
    }
    const refs = referenceIndex(selection, aliases);
    for (const { item, read } of collect(selection, refs, historical, sources)) {
      add(
        item,
        read.flatMap((x) => x.edges)
      );
      seen.add(item.revision_id!);
    }
  }
  // Pre-takeover snapshots without a release have no historical target selection.
  const unattached = (
    await c.query(
      'SELECT d.*,r.id revision_id,r.version,r.snapshot draft,r.format FROM content_items d JOIN core_revisions r ON r.document_id=d.id WHERE NOT EXISTS (SELECT FROM release_members m WHERE m.revision_id=r.id)'
    )
  ).rows;
  for (const item of unattached) {
    const context = [...(baseline ?? []).filter((x) => x.id !== item.id), item];
    const out = collect(context, referenceIndex(context, initialAliases), historical, [item], true)[0];
    add(
      item,
      out.read.flatMap((r) => r.edges)
    );
  }
  await indexBatch(c, batch);
}
export async function saveBlog(c: Client, draft: Draft, version: number) {
  await registerFiles(c);
  const item = await syncBlog(c, draft, version);
  await reindex(c, item);
  return item;
}

function catalogHash(items: Item[]) {
  return digest(
    items
      .filter((x) => x.kind === 'catalog')
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(original)
  );
}
async function hasLibrary(c: Client) {
  return !!(await c.query("SELECT to_regclass('file_access') v")).rows[0].v;
}
async function integrity(c: Client, id: string) {
  const library = await hasLibrary(c);
  const rows = (
    await c.query(
      library
        ? `SELECT DISTINCT a.* FROM file_access a WHERE a.id IN (SELECT file_id FROM release_files WHERE release_id=$1 UNION SELECT source_file FROM release_files JOIN file_facts USING(file_id) WHERE release_id=$1)`
        : 'SELECT DISTINCT a.* FROM release_files f JOIN assets a ON a.id=f.file_id WHERE release_id=$1',
      [id]
    )
  ).rows;
  if (library) await verifyKits(c, id);
  if (library)
    for (const m of (
      await c.query(
        "SELECT r.snapshot FROM release_members m JOIN core_revisions r ON m.revision_id=r.id WHERE m.release_id=$1 AND m.kind='resource' AND r.snapshot ? 'profile'",
        [id]
      )
    ).rows)
      verifyResource(m.snapshot, rows);
  for (let offset = 0; offset < rows.length; offset += 6)
    await Promise.all(
      rows.slice(offset, offset + 6).map(async (a) => {
        requireValue(!a.blocked_at && a.allowed !== false, 'Datei gesperrt: ' + a.id);
        try {
          await verifyBytes(a);
        } catch {
          throw new ContentError('Datei fehlt oder ist beschädigt: ' + a.id);
        }
      })
    );
}
// Bind the reviewed working versions of spatial neighbours to the sealed
// selection without including the contents of any unselected draft.
function watchSpatial(selection: Selection[], items: Item[], inspected: ReturnType<typeof collect>) {
  const versions = new Map(items.map((d) => [d.id, d]));
  const neighbours = new Map<string, Set<string>>();
  function link(a: string, b: string) {
    const ids = neighbours.get(a) ?? new Set<string>();
    ids.add(b);
    neighbours.set(a, ids);
  }
  for (const { item, read } of inspected) {
    if (!item.draft.spatial) continue;
    for (const { edges } of read)
      for (const edge of edges) {
        const id = edge.target ?? edge.medium;
        if (!id) continue;
        link(item.id, id);
        // Incoming bindings matter for changes to a host, model or shared object.
        if (edge.role !== 'destination') link(id, item.id);
      }
  }
  const selected = new Set(selection.map((s) => s.id));
  const scope = new Set(selected);
  for (const id of scope) for (const next of neighbours.get(id) ?? []) scope.add(next);
  const watch = [...scope]
    .filter((id) => !selected.has(id) && versions.has(id))
    .sort()
    .map((id) => {
      const d = versions.get(id)!;
      return { id, version: d.version, archived: !!(d as Fields).archived_at };
    });
  if (watch.length) Object.assign(selection[0], { watch });
}

export async function prepare(c: Client, selection: Selection[], options: Options = {}) {
  const active = await state(c);
  requireValue(!options.initial || !active.release_id, 'Übernahme bereits aktiv');
  selection = selection.map((s) => ({ ...s }));
  const library = await hasLibrary(c);
  const items = await all(c);
  const chosen = new Map((await members(c, active.release_id)).map((x) => [x.id, x]));
  requireValue(new Set(selection.map((s) => s.id)).size === selection.length, 'Doppelte Auswahl');
  // Use one order for concurrent first snapshots of the same selection.
  await c.query('SELECT id FROM content_items WHERE id=ANY($1) ORDER BY id FOR NO KEY UPDATE', [
    selection.map((x) => x.id)
  ]);
  for (const s of selection) {
    const d = items.find((x) => x.id === s.id);
    requireValue(d && d.version === s.version, 'Veralteter Entwurf ' + s.id);
    requireValue(
      d.origin !== 'collection-type' &&
        (d.origin !== 'collection-entry' || options.collectionEntry === d.id),
      'Dieser Sammlungstyp ist nur für die Redaktion bestimmt.'
    );
    requireValue(!(d as Fields).archived_at || s.remove, 'Archivierte Seite zuerst wiederherstellen');
    if (s.remove) {
      requireValue(
        !d.draft.position?.home && !d.draft.area,
        'Startseite und Menübereiche müssen erhalten bleiben'
      );
      chosen.delete(s.id);
      continue;
    }
    if (s.revision) {
      requireValue(options.initial, 'Historische Revision nur bei Übernahme');
      const r = (
        await c.query('SELECT * FROM core_revisions WHERE document_id=$1 AND id=$2', [s.id, s.revision])
      ).rows[0];
      requireValue(r, 'Falsche Revision');
      chosen.set(s.id, {
        ...d,
        version: r.version,
        draft: r.snapshot,
        format: r.format,
        revision_id: r.id
      });
    } else chosen.set(s.id, await freeze(c, d));
  }
  const assets = await files(c);
  const access = new Map<string, Fields>(
    library
      ? (await c.query('SELECT id,source_file,archived,allowed FROM file_access')).rows.map((a) => [
          a.id,
          a
        ])
      : []
  );
  const explicit = new Set(selection.map((s) => s.id));
  // A concrete file reference is an explicit choice of that immutable version.
  for (const d of [...chosen.values()]) {
    if (d.kind === 'media') continue;
    const fileIds = new Set<string>();
    function visit(value: unknown, field = '') {
      if (typeof value === 'string') {
        if (field === 'fileId') fileIds.add(value);
        if (
          ['src', 'srcDark', 'poster', 'sourcePdf', 'downloadFile', 'small', 'thumbnail'].includes(field)
        ) {
          const id = mediaPattern.exec(value)?.[1];
          if (id) fileIds.add(id);
        }
      } else if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) {
          if (k === '_alternatives') continue;
          if (k === 'list' && (value as Fields).type === 'cardGrid' && (value as Fields).modelQuery)
            continue;
          visit(v, k === 'de' || k === 'en' ? field : k);
        }
      }
    }
    visit(
      d.origin === 'collection-entry'
        ? d.draft.sections
        : d.kind === 'post'
          ? { image: d.draft.image, coverVideo: d.draft.coverVideo, sections: d.draft.sections }
          : d.draft
    );
    for (const fileId of fileIds) {
      const a = assets.get(fileId);
      const info = access.get(fileId);
      if (info?.source_file) fileIds.add(info.source_file);
      if (explicit.has(d.id) && info?.archived) {
        const used = await c.query(
          'SELECT 1 FROM release_files WHERE release_id=$1 AND document_id=$2 AND file_id=$3',
          [active.release_id, d.id, fileId]
        );
        requireValue(used.rowCount, 'Archiviertes Medium zuerst wiederherstellen');
      }
      // Domain references name exact file revisions. Reusing an active medium
      // does not implicitly include unrelated library metadata edits.
      if (
        a &&
        (!chosen.has(a.media_id) ||
          (explicit.has(d.id) &&
            ((!d.draft.domain && !d.draft.spatial && d.origin !== 'collection-entry') ||
              (items
                .find((x) => x.id === a.media_id)
                ?.draft.variants?.some((v: Fields) => v.source === fileId) &&
                !chosen.get(a.media_id)?.draft.variants?.some((v: Fields) => v.source === fileId)))))
      ) {
        const m = items.find((x) => x.id === a.media_id);
        requireValue(
          m && !selection.some((s) => s.id === m.id && s.remove),
          'Medienrevision bewusst auswählen'
        );
        if (chosen.get(m.id)?.version !== m.version) chosen.set(m.id, await freeze(c, m));
        if (!selection.some((s) => s.id === m.id)) selection.push({ id: m.id, version: m.version });
      }
    }
  }
  // Widths belong to the selected source revision, never to the newest library entry.
  for (const d of [...chosen.values()])
    if (d.kind === 'media')
      for (const v of d.draft.variants ?? []) {
        if (v.role !== 'width') continue;
        const a = assets.get(v.file);
        if (!a || chosen.has(a.media_id)) continue;
        const m = items.find((x) => x.id === a.media_id);
        requireValue(
          m && access.get(v.file)?.allowed && !selection.some((s) => s.id === m.id && s.remove),
          'Bildvariante prüfen'
        );
        chosen.set(m.id, await freeze(c, m));
        selection.push({ id: m.id, version: m.version });
      }
  const list = [...chosen.values()];
  const pages = list.some((x) => x.draft.pageSpec);
  if (pages || list.some((x) => x.kind === 'menu' && x.draft.area))
    requireValue(
      list.filter((x) => x.draft.position?.home && x.kind === 'catalog' && x.source_key === 'home')
        .length === 1,
      'Startseite fehlt'
    );
  const pinned = new Map<string, Fields>();
  for (const row of (
    await c.query(`SELECT DISTINCT ON (m.revision_id,locale) m.revision_id,locale,payload,m.document_id,snapshot,generation FROM activations
    JOIN release_members m USING(release_id) JOIN release_outputs USING(release_id,document_id) JOIN core_revisions cr ON cr.id=m.revision_id
    WHERE m.kind IN ('post','catalog','page') ORDER BY m.revision_id,locale,generation DESC`)
  ).rows) {
    localFiles(row.payload);
    pinned.set(row.revision_id + ':' + row.locale, row.payload);
    const key = 'last:' + row.document_id + ':' + row.locale;
    if (!pinned.has(key) || BigInt(pinned.get(key)!.generation) < BigInt(row.generation))
      pinned.set(key, row);
  }
  const { paths, outputs, claims, inspected } = project(
    list,
    await prior(c),
    options.history ?? [],
    assets,
    options.key,
    options.initial ? undefined : referenceIndex(items, await prior(c)).ambiguous,
    pinned
  );
  for (const out of outputs)
    if (out.item.draft.template === 'standard' || out.item.draft.domain === 'model') {
      const old = pinned.get('last:' + out.item.id + ':' + out.locale)?.payload;
      const { updatedAt, ...previous } = old ?? {};
      if (out.item.kind === 'catalog' && out.item.draft.domain === 'model' && !old?.model) continue;
      if (!old?.template && out.item.kind === 'catalog') continue;
      out.payload.updatedAt = isDeepStrictEqual(previous, JSON.parse(JSON.stringify(out.payload)))
        ? updatedAt
        : new Date().toISOString();
    }
  const records = (
    await c.query(`SELECT DISTINCT ON (m.revision_id,o.locale) m.revision_id,o.locale,o.payload,a.generation,m.document_id
  FROM activations a JOIN release_members m USING(release_id) JOIN release_outputs o USING(release_id,document_id)
  WHERE m.kind='post' ORDER BY m.revision_id,o.locale,a.generation DESC`)
  ).rows;
  const previous = (await c.query('SELECT * FROM published_documents')).rows;
  for (const item of list.filter((x) => x.kind === 'post')) {
    const pair = outputs.filter((o) => o.item === item);
    const old = previous.filter((p) => p.document_id === item.source_key);
    if (!options.initial && !old.length) {
      const past = records
        .filter((x) => x.document_id === item.id)
        .sort((a, b) => Number(b.generation) - Number(a.generation));
      for (const p of past.slice(0, 2)) old.push({ ...p, post: p.payload });
    }
    const compare = (p: Fields) => {
      const { updatedAt, sharePath, ...fields } = p;
      return JSON.parse(
        JSON.stringify(fields).replace(/http:\/\/127\.0\.0\.1:\d+\/media\//g, '/media/')
      );
    };
    const different = pair.some((o) => {
      const before = old.find((p) => p.locale === o.locale);
      return before && !isDeepStrictEqual(compare(before.post), compare(o.payload));
    });
    if (options.initial)
      requireValue(!different && old.length === 2, 'Abweichende Projektion ' + item.source_key);
    const sameRevision = old.length === 2 && old.every((p) => p.revision_id === item.revision_id);
    const updatedAt =
      different && !sameRevision
        ? new Date().toISOString()
        : old.length
          ? old[0].post.updatedAt
          : item.draft.updatedAt;
    for (const o of pair) {
      if (options.initial) {
        const original = old.find((p) => p.locale === o.locale);
        requireValue(
          o.search === original.search_body &&
            o.payload.slug === original.slug &&
            Date.parse(o.date!) === original.article_date.getTime(),
          'Abweichende Such- oder Zeitdaten ' + item.source_key
        );
      }
      const published = records.find((r) => r.revision_id === item.revision_id && r.locale === o.locale);
      const effective = published ? published.payload.updatedAt : updatedAt;
      if (effective) o.payload.updatedAt = effective;
      else delete o.payload.updatedAt;
    }
  }
  watchSpatial(selection, items, inspected);
  const id = (
    await c.query(
      'INSERT INTO releases(base_generation,selection,catalog_hash,resolver) VALUES($1,$2,$3,$4) RETURNING id',
      [
        active.generation,
        JSON.stringify(selection),
        catalogHash(pages ? items : list),
        pages ? 'studio-pages/1' : resolver
      ]
    )
  ).rows[0].id as string;
  // Bulk writes keep the number of queries independent of links, sections and languages.
  const insert = async (
    table: 'release_members' | 'release_outputs' | 'release_routes' | 'release_claims' | 'release_files',
    rows: Fields[]
  ) => {
    if (rows.length)
      await c.query(`INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table},$1)`, [
        JSON.stringify(rows)
      ]);
  };
  await insert(
    'release_members',
    list.map((x) => ({ release_id: id, document_id: x.id, kind: x.kind, revision_id: x.revision_id }))
  );
  if (options.interrupt === 'members') throw Error('interrupt: members');
  const revisionIds = list.map((x) => x.revision_id);
  // Concurrent candidates may reuse an immutable revision. Lock in deterministic order.
  await c.query('SELECT id FROM core_revisions WHERE id=ANY($1) ORDER BY id FOR NO KEY UPDATE', [
    revisionIds
  ]);
  const indexed = new Set(
    (
      await c.query('SELECT DISTINCT revision_id FROM content_refs WHERE revision_id=ANY($1)', [
        revisionIds
      ])
    ).rows.map((r) => r.revision_id)
  );
  const refs = inspected
    .filter(({ item }) => !indexed.has(item.revision_id))
    .flatMap(({ item, read }) =>
      read.flatMap((r) =>
        r.edges.map((e) => ({
          source_id: item.id,
          source_version: item.version,
          revision_id: item.revision_id,
          locale: e.locale,
          pointer: e.pointer,
          role: e.role,
          target_id: e.target,
          anchor: e.anchor,
          media_id: e.medium,
          file_id: e.file
        }))
      )
    );
  if (refs.length)
    await c.query(
      'INSERT INTO content_refs SELECT * FROM jsonb_populate_recordset(NULL::content_refs,$1)',
      [JSON.stringify(refs)]
    );
  const key = (o: (typeof outputs)[number]) => ({
    release_id: id,
    document_id: o.item.id,
    locale: o.locale
  });
  await insert(
    'release_outputs',
    outputs.map((o) => ({
      ...key(o),
      payload: o.payload,
      search_body: o.search,
      article_date: o.date,
      image_mime: o.mime
    }))
  );
  await insert(
    'release_routes',
    outputs
      .filter((o) => paths.has(o.item.id))
      .map((o) => ({ ...key(o), path: paths.get(o.item.id)![o.locale] }))
  );
  await insert(
    'release_files',
    outputs.flatMap((o) =>
      o.files.map((f) => ({
        ...key(o),
        pointer: f.pointer,
        role: f.role,
        media_id: f.medium,
        file_id: f.file
      }))
    )
  );
  await insert(
    'release_claims',
    claims.map((a) => ({ ...a, release_id: id }))
  );
  await integrity(c, id);
  await c.query(
    'UPDATE releases SET digest=release_manifest(id),sealed_at=clock_timestamp() WHERE id=$1',
    [id]
  );
  const owner = previewOwner.getStore();
  if (owner) await bindProof(c, id, owner);
  return id;
}
export async function preview(c: Client, id: string) {
  const r = (
    await c.query(
      `SELECT * FROM releases WHERE id=$1 AND sealed_at>now()-interval '10 minutes' AND digest=release_manifest(id)`,
      [id]
    )
  ).rows[0];
  requireValue(r, 'Vorschau abgelaufen');
  const outputs = (
    await c.query('SELECT * FROM release_outputs WHERE release_id=$1 ORDER BY document_id,locale', [id])
  ).rows;
  const differences = (
    await c.query(
      `WITH old AS (SELECT * FROM release_routes WHERE release_id=(SELECT release_id FROM activations WHERE generation=$2)),
 proposed AS (SELECT * FROM release_routes WHERE release_id=$1)
 SELECT document_id,locale,old.path AS before,proposed.path AS after,
 (SELECT jsonb_agg(jsonb_build_object('source',f.source_id,'field',f.pointer)) FROM content_refs f JOIN release_members m ON f.revision_id=m.revision_id WHERE f.target_id=COALESCE(old.document_id,proposed.document_id) AND f.locale=COALESCE(old.locale,proposed.locale) AND m.release_id=$1) incoming
 FROM old FULL JOIN proposed USING(document_id,locale) WHERE old.path IS DISTINCT FROM proposed.path`,
      [id, r.base_generation]
    )
  ).rows;
  return { outputs, differences, base: r.base_generation };
}
async function flip(c: Client, id: string, rollback?: string, interrupt = false) {
  const r = (
    await c.query('SELECT *,digest=release_manifest(id) verified FROM releases WHERE id=$1', [id])
  ).rows[0];
  requireValue(
    r?.verified && [resolver, 'studio-pages/1'].includes(r.resolver),
    'Release unvollständig oder inkompatibel'
  );
  const inventory = await all(c),
    selected = await members(c, id);
  const scope = new Set(selected.map((x) => x.id));
  requireValue(
    catalogHash(selected) ===
      catalogHash(r.resolver === resolver ? inventory : inventory.filter((x) => scope.has(x.id))) &&
      catalogHash(inventory) === r.catalog_hash,
    'Katalogstand prüfen'
  );
  if (rollback !== undefined)
    requireValue(
      (await c.query('SELECT 1 FROM activations WHERE release_id=$1', [id])).rowCount,
      'Kein früheres Release'
    );
  await integrity(c, id);
  await c.query('SELECT pg_advisory_xact_lock(40404)');
  const active = await state(c);
  requireValue(
    active.generation === (rollback ?? r.base_generation),
    'Veraltete Freigabe. Unterschiede prüfen und neu vorbereiten.'
  );
  if (rollback === undefined) {
    const watch = r.selection[0]?.watch as
      { id: string; version: number; archived: boolean }[] | undefined;
    if (watch?.length) {
      const found = new Map(
        (
          await c.query(
            'SELECT id,version,source_key,archived_at FROM content_items WHERE id=ANY($1) ORDER BY id FOR NO KEY UPDATE',
            [watch.map((w) => w.id)]
          )
        ).rows.map((d) => [d.id, d])
      );
      for (const w of watch) {
        const d = found.get(w.id);
        requireValue(
          d?.version === w.version && !!d.archived_at === w.archived,
          'Abhängigkeit inzwischen verändert · ' + (d?.source_key ?? w.id) + ' · Vergleich neu erstellen'
        );
      }
    }
    for (const s of [...r.selection].sort((a, b) => a.id.localeCompare(b.id))) {
      const d = (await c.query('SELECT * FROM content_items WHERE id=$1 FOR UPDATE', [s.id])).rows[0];
      requireValue(
        d?.version === s.version && (!d.archived_at || s.remove),
        'Entwurf inzwischen verändert'
      );
      if (d.kind === 'post')
        requireValue(
          (await c.query('SELECT version FROM documents WHERE id=$1 FOR UPDATE', [d.source_key])).rows[0]
            ?.version === s.version,
          'Blog inzwischen verändert'
        );
    }
  }
  if (await hasLibrary(c)) {
    const scope = `SELECT file_id FROM release_files WHERE release_id=$1 UNION SELECT source_file FROM release_files JOIN file_facts USING(file_id) WHERE release_id=$1`;
    await c.query(
      `SELECT id FROM content_items WHERE id IN (SELECT media_id FROM assets WHERE id IN (` +
        scope +
        `)) ORDER BY id FOR UPDATE`,
      [id]
    );
    await c.query(`SELECT id FROM assets WHERE id IN (` + scope + `) ORDER BY id FOR UPDATE`, [id]);
    await integrity(c, id);
  }
  const files = (
    await c.query(
      'SELECT * FROM assets WHERE id IN (SELECT file_id FROM release_files WHERE release_id=$1) ORDER BY id FOR UPDATE',
      [id]
    )
  ).rows;
  requireValue(
    files.every((a) => !a.blocked_at),
    'Dateisperre'
  );
  const proposals = (await c.query('SELECT * FROM release_claims WHERE release_id=$1', [id])).rows;
  const claims = await prior(c);
  for (const a of proposals) {
    const conflict = claims.find(
      (b) =>
        b.namespace === a.namespace &&
        (b.path === a.path || (a.namespace === 'go' && a.document_id === b.document_id))
    );
    if (conflict)
      requireValue(
        conflict.path === a.path && conflict.document_id === a.document_id,
        'Reservierung inzwischen geändert'
      );
  }
  await c.query(
    'INSERT INTO route_claims SELECT namespace,path,document_id FROM release_claims WHERE release_id=$1 ON CONFLICT(namespace,path) DO NOTHING',
    [id]
  );
  await c.query(
    'UPDATE assets SET released_at=clock_timestamp() WHERE released_at IS NULL AND id IN (SELECT file_id FROM release_files WHERE release_id=$1)',
    [id]
  );
  // Legacy readers and imports see a compatibility projection of exactly this release.
  await c.query('DELETE FROM published_documents');
  await c.query(
    `INSERT INTO published_documents(document_id,locale,slug,revision_id,article_date,post,search_body)
 SELECT o.payload->>'id',o.locale,o.payload->>'slug',m.revision_id,o.article_date,o.payload-'sharePath',o.search_body
 FROM release_outputs o JOIN release_members m USING(release_id,document_id) WHERE release_id=$1 AND kind='post'`,
    [id]
  );
  await c.query(
    `UPDATE documents d SET released_version=(SELECT r.version FROM release_members m JOIN core_revisions r ON r.id=m.revision_id
 JOIN content_items i ON i.id=m.document_id WHERE m.release_id=$1 AND i.kind='post' AND i.source_key=d.id)`,
    [id]
  );
  const generation = (BigInt(active.generation) + 1n).toString();
  await c.query('INSERT INTO activations(generation,release_id,reason) VALUES($1,$2,$3)', [
    generation,
    id,
    rollback !== undefined ? 'rollback' : 'publish'
  ]);
  await c.query(
    'INSERT INTO active_release(generation) VALUES($1) ON CONFLICT(singleton) DO UPDATE SET generation=excluded.generation',
    [generation]
  );
  if (interrupt) throw Error('interrupt: commit');
  return generation;
}
export function activate(c: Client, id: string, interrupt = false) {
  return flip(c, id, undefined, interrupt);
}
export function rollback(c: Client, id: string, expected: string) {
  requireValue(/^\d+$/.test(expected), 'Generation fehlt');
  return flip(c, id, expected);
}
export async function publish(c: Client, draft: Draft, version: number) {
  const item = await saveBlog(c, draft, version);
  return activate(c, await prepare(c, [{ id: item.id, version }]));
}
