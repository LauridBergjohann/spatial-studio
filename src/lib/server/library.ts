import { derive, group } from './pictures.ts';
import { prepareFile } from './formats.ts';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { db, transaction } from './db.ts';
import { metadata, isPhoto, type Detail, type Listing, type Use } from '../library.ts';
import { localize, parseDraft, privateUrl, type Fields, type Locale } from '../content.ts';
import { prepareImage, persistImage, type Prepared } from './media.ts';
import {
  digest,
  freeze,
  change,
  identity,
  requireValue,
  uuid,
  type Client,
  type Item
} from './records.ts';
import { reindex, state, prepare, saveBlog, rollback } from './publication.ts';

const value = z.string().trim().max(2048),
  pair = z.strictObject({ de: value, en: value }),
  many = z.array(z.string().trim().min(1).max(64)).max(60);
const meta = z.strictObject({
  title: pair,
  description: pair,
  alt: pair,
  tags: many,
  collections: many,
  source: value,
  creator: value,
  rights: value,
  expiry: z.iso.date().nullable()
});
const base = { id: uuid, version: z.int().positive() },
  pick = z.object({
    id: uuid,
    version: z.int().positive(),
    locale: z.enum(['de', 'en']),
    pointer: z.string().max(1200),
    locator: z.string().optional(),
    file: z.uuid()
  });
const command = z.discriminatedUnion('action', [
  z.object({ ...base, action: z.literal('save'), meta }),
  z.object({ ...base, action: z.literal('archive'), archive: z.boolean() }),
  z.object({ ...base, action: z.literal('block'), file: z.uuid(), generation: z.string() }),
  z.object({
    ...base,
    action: z.literal('replace'),
    file: z.uuid(),
    picks: z.array(pick).min(1).max(500),
    review: z.boolean(),
    adopt: z.boolean().default(false),
    generation: z.string()
  }),
  z.object({ action: z.literal('rollback'), generation: z.string(), release: z.uuid() })
]);
export async function lockMedium(c: Client, id: string, version: number): Promise<Item> {
  const m = (await c.query("SELECT * FROM content_items WHERE id=$1 AND kind='media' FOR UPDATE", [id]))
    .rows[0];
  requireValue(m && m.version === version, 'Versionskonflikt. Medium neu laden und Auswahl prüfen.');
  return m;
}
export async function ingest(
  c: Client,
  image: Prepared,
  retry: string = randomUUID(),
  target?: { id: string; version: number },
  facts?: { spec?: Fields; source?: string; recipe?: Fields },
  children: Prepared[] = []
) {
  const { asset, digest } = image;
  z.uuidv4().parse(retry);
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 50))', [retry]);
  if ((await c.query("SELECT to_regclass('retired_files') t")).rows[0].t)
    requireValue(
      !(await c.query('SELECT FROM retired_files WHERE storage_key=$1', [retry])).rowCount,
      'Upload bereits gelöscht'
    );
  const old = (await c.query('SELECT * FROM assets WHERE storage_key=$1', [retry])).rows[0];
  if (old) {
    requireValue(
      old.digest === digest && old.name === asset.name && (!target || target.id === old.media_id),
      'Upload-ID bereits vergeben'
    );
    return { id: old.media_id as string, file: old.id as string };
  }
  const m = target ? await lockMedium(c, target.id, target.version) : undefined;
  const current =
    m && (await c.query('SELECT * FROM file_access WHERE id=$1', [m.draft.fileId])).rows[0];
  if (m)
    requireValue(
      current &&
        !current.archived &&
        !current.source_file &&
        (current.mime === asset.mime || (isPhoto(current.mime) && isPhoto(asset.mime))),
      'Andere Medienart oder archivierte Fassung'
    );
  await persistImage(image, c, false, retry);
  const doc = { ...m?.draft, fileId: asset.id, hash: digest, name: asset.name };
  if (children.length)
    Object.assign(doc, {
      variants: [
        ...(m?.draft.variants ?? []),
        ...children.map((x) => ({ source: asset.id, file: x.asset.id, role: 'width', proof: 'scaled' }))
      ]
    });
  const medium = m ? await change(c, m, doc) : await identity(c, 'media', asset.id, doc);
  await c.query('UPDATE assets SET media_id=$1 WHERE id=$2', [medium.id, asset.id]);
  if (facts) {
    if (facts.source)
      requireValue(
        (
          await c.query(
            'SELECT id FROM file_access WHERE id=$1 AND allowed AND source_file IS NULL AND NOT archived',
            [facts.source]
          )
        ).rowCount,
        'Ursprungsdatei fehlt oder gesperrt'
      );
    await c.query('INSERT INTO file_facts VALUES($1,$2,$3,$4)', [
      asset.id,
      facts.source,
      facts.spec ?? {},
      facts.recipe
    ]);
  }
  for (const child of children)
    await ingest(c, child, randomUUID(), undefined, {
      spec: { size: child.data.length },
      source: asset.id,
      recipe: { kind: 'width', width: child.asset.width }
    });
  await freeze(c, medium);
  return { id: medium.id, file: asset.id };
}
export async function receive(data: FormData) {
  const f = data.get('file');
  requireValue(f instanceof File && f.size > 0, 'Datei fehlt');
  const target = data.has('id')
    ? z.object(base).parse({ id: data.get('id'), version: Number(data.get('version')) })
    : undefined;
  const { image, spec } = await prepareFile(f);
  const sizes = await derive(image);
  return transaction((c) => ingest(c, image, String(data.get('retry')), target, { spec }, sizes));
}
const active = `SELECT DISTINCT file_id FROM release_files JOIN activations USING(release_id) JOIN active_release USING(generation)`;
const versions = `SELECT f.*,row_number() OVER(PARTITION BY media_id ORDER BY created_at,id)::int AS n FROM file_access f`;
export async function browse(p: URLSearchParams): Promise<Listing> {
  const get = (k: string) => (p.get(k) ?? '').trim().slice(0, 200);
  const order =
    get('order') === 'name'
      ? 'name,id'
      : get('order') === 'old'
        ? 'created_at,id'
        : 'created_at DESC,id DESC';
  const offset = z
    .int()
    .min(0)
    .max(1e7)
    .parse(Number(get('offset')));
  const result = await db.query(
    `WITH files AS MATERIALIZED (` +
      versions +
      `), active AS (` +
      active +
      `),
 related AS (SELECT id file_id,id FROM files UNION SELECT id,source_file FROM files WHERE source_file IS NOT NULL UNION SELECT file_id,source_id FROM image_links),
 live AS (SELECT media_id,array_agg(DISTINCT n ORDER BY n) nums, bool_or(f.id<>r.file_id) indirect
 FROM related r JOIN active USING(file_id) JOIN files f ON f.id=r.id GROUP BY media_id),
 occurrences AS (SELECT source_id,locale,pointer,file_id FROM content_refs WHERE revision_id IS NULL AND file_id IS NOT NULL
 UNION SELECT p.source_id,p.locale,p.pointer||r.pointer,r.file_id FROM content_refs p JOIN content_refs r ON p.target_id=r.source_id AND p.locale=r.locale
 WHERE p.revision_id IS NULL AND r.revision_id IS NULL AND p.role='embed' AND r.file_id IS NOT NULL),
 drafts AS (SELECT media_id,count(*)::int uses FROM occurrences JOIN related USING(file_id) JOIN files USING(id) GROUP BY media_id),
 history AS (SELECT DISTINCT f.media_id FROM release_files JOIN activations USING(release_id) JOIN related r USING(file_id) JOIN files f ON f.id=r.id),
 matched AS (SELECT m.id,m.version,a.created_at,a.id file,a.mime,a.n,l.indirect,h.media_id IS NOT NULL history,coalesce(l.nums,'{}') live,
 m.draft#>'{meta,title}' title, coalesce(nullif(m.draft#>>'{meta,title,de}',''),nullif(m.draft#>>'{meta,title,en}',''),a.name) name,
 a.released_at IS NOT NULL released,a.allowed,a.archived,coalesce(d.uses,0) uses
 FROM content_items m JOIN files a ON a.id::text=m.draft->>'fileId' AND m.id=a.media_id
 LEFT JOIN history h ON h.media_id=m.id LEFT JOIN live l ON l.media_id=m.id LEFT JOIN drafts d ON d.media_id=m.id
 WHERE m.kind='media'
 AND ($5='all' OR NOT EXISTS(SELECT FROM image_links WHERE file_id=a.id AND ($5<>'pick' OR role IN ('width','thumbnail'))))
 AND ($1='' OR strpos(lower((m.draft-'hash')::text),lower($1))>0 OR EXISTS(SELECT FROM files b WHERE b.media_id=m.id AND strpos(lower(b.name),lower($1))>0))
 AND ($2='' OR (m.draft#>'{meta,collections}') ? $2)
 AND ($3='' OR a.mime=$3 OR ($3='video' AND a.mime IN ('video/mp4','video/webm')) OR ($3='image' AND a.mime IN ('image/webp','image/png','image/jpeg')))
 AND CASE $4 WHEN 'live' THEN l.nums IS NOT NULL WHEN 'draft' THEN d.uses>0 WHEN 'history' THEN h.media_id IS NOT NULL AND l.nums IS NULL WHEN 'unused' THEN d.uses IS NULL AND l.nums IS NULL AND h.media_id IS NULL WHEN 'private' THEN a.released_at IS NULL ELSE true END
 AND CASE $5 WHEN 'archive' THEN a.archived WHEN 'blocked' THEN EXISTS(SELECT FROM files x WHERE x.media_id=m.id AND NOT allowed)
 WHEN 'missing' THEN coalesce(m.draft#>>'{meta,alt,de}','')='' OR coalesce(m.draft#>>'{meta,alt,en}','')='' OR coalesce(m.draft#>>'{meta,rights}','')=''
 WHEN 'all' THEN true WHEN 'pick' THEN a.allowed AND NOT a.archived ELSE NOT a.archived END)
 SELECT (SELECT count(*)::int FROM retired_files WHERE cleaned_at IS NULL) pending,(SELECT count(*)::int FROM content_items WHERE kind='media') total,(SELECT count(*)::int FROM matched) count,
 ARRAY(SELECT DISTINCT jsonb_array_elements_text(draft#>'{meta,collections}') c FROM content_items WHERE kind='media' ORDER BY c LIMIT 200) collections,
 ARRAY(SELECT to_jsonb(x) FROM (SELECT * FROM matched ORDER BY ` +
      order +
      ` LIMIT 24 OFFSET $6)x) rows`,
    [get('q'), get('collection'), get('mime'), get('usage'), get('status'), offset]
  );
  return result.rows[0];
}
export async function detail(c: Client, id: string): Promise<Detail> {
  const m = (await c.query("SELECT * FROM content_items WHERE id=$1 AND kind='media'", [uuid.parse(id)]))
    .rows[0];
  requireValue(m, 'Medium fehlt');
  const { generation } = await state(c);
  const previous = (
    await c.query(
      'SELECT release_id FROM activations WHERE generation<$1 ORDER BY generation DESC LIMIT 1',
      [generation]
    )
  ).rows[0]?.release_id;
  const files = (
    await c.query(
      `SELECT id,name,n,allowed,mime,media_id medium,created_at,width,height,released_at IS NOT NULL released,id IN (` +
        active +
        `) active,source_file,spec,recipe FROM (` +
        versions +
        ` WHERE media_id=$1)v ORDER BY n DESC`,
      [id]
    )
  ).rows;
  const uses = (
    await c.query(
      `WITH versions AS (` +
        versions +
        `), related AS (SELECT * FROM versions WHERE media_id=$1 OR id IN(SELECT file_id FROM image_links WHERE owner=$1) OR source_file IN(SELECT id FROM versions WHERE media_id=$1)),
 outputs AS (SELECT release_id,max(generation) generation FROM activations GROUP BY release_id),
 links AS (
 SELECT d.id,d.source_key key,d.kind,r.locale,r.pointer,r.role,d.version,d.draft,r.file_id file,
 'Entwurf' stage,NULL::uuid release,NULL::bigint generation,d.version IS DISTINCT FROM (SELECT r.version FROM release_members m JOIN core_revisions r ON r.id=m.revision_id JOIN activations a USING(release_id) WHERE m.document_id=d.id AND a.generation=$2) dirty
 FROM content_refs r JOIN content_items d ON r.source_id=d.id LEFT JOIN documents b ON d.source_key=b.id
 WHERE revision_id IS NULL AND r.file_id IN(SELECT id FROM related)
 UNION ALL SELECT d.id,d.source_key,d.kind,p.locale,p.pointer||r.pointer,r.role,d.version,d.draft,r.file_id,
 'Entwurf',NULL::uuid,NULL::bigint,false
 FROM content_refs p JOIN content_items d ON d.id=p.source_id JOIN content_refs r ON r.source_id=p.target_id AND r.locale=p.locale
 WHERE p.revision_id IS NULL AND p.role='embed' AND r.revision_id IS NULL AND r.file_id IN(SELECT id FROM related)
 UNION ALL SELECT d.id,d.source_key,d.kind,f.locale,f.pointer,f.role,r.version,r.snapshot,f.file_id,
 CASE WHEN o.generation=$2 THEN 'Aktiv' ELSE 'Historie' END,o.release_id,o.generation,false
 FROM release_files f JOIN outputs o USING(release_id) JOIN release_members l USING(release_id,document_id)
 JOIN core_revisions r ON r.id=l.revision_id JOIN content_items d ON d.id=f.document_id
 WHERE f.file_id IN(SELECT id FROM related))
 SELECT l.id,key,kind,locale,pointer,role,version,file,stage,release,generation,dirty,v.n,v.allowed,v.source_file,v.recipe->>'page' page,
 (SELECT src.n FROM versions src WHERE src.id=v.source_file) source_version,
 coalesce(draft->'title'->>locale,draft->>'name',key) label,
 CASE WHEN pointer LIKE '/sections/%' THEN draft->'sections'->(split_part(pointer,'/',3)::int)->>'id' END section
 FROM links l JOIN related v ON v.id=file ORDER BY generation DESC NULLS FIRST,key,locale,pointer`,
      [id, generation]
    )
  ).rows;
  const posts = new Map(
    (
      await c.query(
        `SELECT d.id,d.draft,o.payload,o.locale FROM content_items d LEFT JOIN release_outputs o ON o.document_id=d.id AND o.release_id=(SELECT release_id FROM activations WHERE generation=$1) WHERE (d.kind IN ('post','page','catalog','menu') OR d.draft->>'domain'='reference') AND d.id=ANY($2)`,
        [generation, [...new Set(uses.map((u) => u.id))]]
      )
    ).rows.map((r) => [r.id + ':' + r.locale, r])
  );
  for (const use of uses) {
    if (use.stage !== 'Entwurf') continue;
    const row = posts.get(use.id + ':' + use.locale) ?? posts.get(use.id + ':null');
    if (!row) continue;
    const draft = localize(row.draft, use.locale);
    Object.assign(use, locate(draft, use.pointer));
    use.shared = !!row.draft.domain;
    use.dirty = !row.payload || use.dirty;
    if (use.role !== 'src') continue;
    const path: string[] = use.pointer.split('/').slice(1, -1);
    const get = (o: any) => path.reduce((v, k) => v?.[k], o);
    const img = get(localize(row.draft, use.locale));
    if (img && !img.decorative && !img.alt?.trim()) use.inherited = get(row.payload)?.alt ?? '';
  }
  return {
    id,
    generation,
    previous,
    version: m.version,
    name: m.draft.name ?? m.source_key,
    archived: !!m.archived_at,
    variants: (
      await c.query(
        `SELECT f.id,f.name,f.media_id medium,f.mime,f.width,f.height,f.allowed,f.spec,f.recipe,f.source_file,l.role,l.proof,l.source_id source,
 (SELECT count(*)::int FROM content_refs WHERE file_id=f.id AND revision_id IS NULL) uses,
 EXISTS(SELECT FROM release_files WHERE file_id=f.id) historical
 FROM image_links l JOIN file_access f ON f.id=l.file_id WHERE l.owner=$1 ORDER BY l.role,f.width`,
        [id]
      )
    ).rows,
    files,
    uses,
    meta: m.draft.meta ?? metadata()
  };
}
function locate(draft: Fields, pointer: string) {
  const ids: string[] = [],
    trail: string[] = [];
  let node = draft;
  for (const part of pointer.split('/').slice(1)) {
    node = node?.[part];
    if (node && typeof node === 'object' && !Array.isArray(node)) {
      const id = node._key ?? node.id;
      ids.push(id ? '@' + id : part);
      if (id) trail.push(String(node.title || node.label || node.id || node.type || +part + 1));
    } else ids.push(part);
  }
  return { locator: digest(ids), trail: trail.join(' → ') };
}
function replaceAt(
  draft: Fields,
  p: Pick<Use, 'pointer' | 'locale' | 'file'>,
  file: string,
  adopt: boolean
) {
  const parts = p.pointer
    .slice(1)
    .split('/')
    .map((k) => k.replaceAll('~1', '/').replaceAll('~0', '~'));
  const field = parts.pop()!;
  requireValue(
    ['src', 'srcDark', 'poster', 'sourcePdf', 'downloadFile'].includes(field),
    'Nur direkte Medienfelder'
  );
  let node = draft,
    localized = false;
  for (const part of parts) {
    if (Object.hasOwn(node, p.locale)) {
      node = node[p.locale];
      localized = true;
    }
    requireValue(Object.hasOwn(node, part), 'Fundstelle geändert');
    node = node[part];
  }
  const value = node[field];
  requireValue(
    (typeof value === 'string' ? value : value?.[p.locale]) === privateUrl(p.file),
    'Fundstelle geändert'
  );
  if (draft.domain) {
    requireValue(
      ['model', 'reference'].includes(draft.domain) && ['poster', 'src'].includes(field),
      'Gemeinsames Bildfeld prüfen'
    );
    node[field] = privateUrl(file);
    if (field === 'src') for (const k of ['thumbnail', 'small', 'width', 'height']) delete node[k];
    return;
  }
  if (
    adopt &&
    field === 'src' &&
    !localize(node, p.locale).decorative &&
    !localize(node, p.locale).alt?.trim()
  ) {
    node.altRefresh = { ...node.altRefresh, [p.locale]: randomUUID() };
  }
  if (localized && typeof value === 'string') node[field] = privateUrl(file);
  else
    node[field] = {
      ...(typeof value === 'string' ? { de: value, en: value } : value),
      [p.locale]: privateUrl(file)
    };
}
export async function commandFor(input: unknown) {
  if ((input as Fields)?.action === 'group')
    return transaction((c) => group(c, input)) as Promise<{ id: string; candidate?: string }>;
  const op = command.parse(input);
  return transaction(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(40404)');
    if (op.action === 'rollback') return { generation: await rollback(c, op.release, op.generation) };
    const m = await lockMedium(c, op.id, op.version);
    if ('generation' in op)
      requireValue(
        (await state(c)).generation === op.generation,
        'Freigabe inzwischen geändert. Auswahl erneut prüfen.'
      );
    if (op.action === 'replace') {
      const file = (
        await c.query(
          'SELECT * FROM file_access WHERE id=$1 AND media_id=$2 AND allowed AND NOT archived',
          [op.file, m.id]
        )
      ).rows[0];
      requireValue(
        file &&
          (isPhoto(file.mime) ||
            ['application/pdf', 'video/mp4', 'video/webm', 'text/vtt'].includes(file.mime)),
        'Datei gesperrt oder archiviert'
      );
      const selection = [];
      for (const id of [...new Set(op.picks.map((x) => x.id))].sort()) {
        const current = (
          await c.query(
            `SELECT d.*,r.version released_version FROM content_items d LEFT JOIN release_members m ON m.document_id=d.id AND m.release_id=$2 LEFT JOIN core_revisions r ON r.id=m.revision_id WHERE d.id=$1 AND (d.kind IN ('post','page','catalog','menu') OR d.draft->>'domain'='reference') FOR UPDATE OF d`,
            [id, (await state(c)).release_id]
          )
        ).rows[0];
        requireValue(current && !current.archived_at, 'Unbekanntes Dokument');
        const b =
          current.kind === 'post'
            ? (await c.query('SELECT * FROM documents WHERE id=$1 FOR UPDATE', [current.source_key]))
                .rows[0]
            : current;
        requireValue(b && b.version === current.version, 'Version geändert');
        const picks = op.picks.filter((p) => p.id === id);
        requireValue(
          picks.every((p) => p.version === b.version),
          'Versionskonflikt. Verwendungen erneut prüfen.'
        );
        requireValue(
          !op.review || b.version === b.released_version,
          'Andere Entwurfsänderungen. Bitte einzeln im Dokument prüfen.'
        );
        const changed = new Set<string>();
        for (const p of picks) {
          requireValue(
            p.file !== op.file &&
              (
                await c.query(
                  'SELECT 1 FROM content_refs WHERE source_id=$1 AND revision_id IS NULL AND media_id=$2 AND pointer=$3 AND locale=$4 AND file_id=$5 AND source_version=$6',
                  [id, m.id, p.pointer, p.locale, p.file, b.version]
                )
              ).rowCount,
            'Auswahl veraltet'
          );
          requireValue(
            (p.locator || b !== current) &&
              (!p.locator || locate(localize(b.draft, p.locale), p.pointer).locator === p.locator),
            'Verwendung verschoben. Auswahl erneut prüfen.'
          );
          if (b.draft.domain) {
            requireValue(isPhoto(file.mime), 'Bilddatei erwartet');
            if (changed.has(p.pointer)) continue;
            changed.add(p.pointer);
          }
          replaceAt(b.draft, p, file.id, op.adopt);
        }
        if (current.kind !== 'post') {
          const updated = await change(c, current, b.draft);
          await reindex(c, updated);
          selection.push({ id, version: updated.version });
          continue;
        }
        const draft = parseDraft(b.draft);
        await c.query('UPDATE documents SET draft=$2,version=version+1,updated_at=now() WHERE id=$1', [
          b.id,
          draft
        ]);
        const saved = await saveBlog(c, draft, b.version + 1);
        selection.push({ id, version: saved.version });
      }
      return { candidate: op.review ? await prepare(c, selection) : null };
    }
    if (op.action === 'block') {
      requireValue(
        (
          await c.query(
            'UPDATE assets SET blocked_at=now() WHERE id=$1 AND media_id=$2 AND blocked_at IS NULL',
            [op.file, m.id]
          )
        ).rowCount,
        'Keine sperrbare Datei'
      );
    }
    if (op.action === 'archive')
      await c.query('UPDATE content_items SET archived_at=CASE WHEN $2 THEN now() END WHERE id=$1', [
        m.id,
        op.archive
      ]);
    await freeze(c, await change(c, m, op.action === 'save' ? { ...m.draft, meta: op.meta } : m.draft));
    return { id: m.id };
  });
}
