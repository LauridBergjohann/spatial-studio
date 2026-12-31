import { isDeepStrictEqual as same } from 'node:util';
import { sectionKeys } from '../section-keys.ts';
import { db, transaction } from './db.ts';
import { activate, prepare, saveBlog } from './publication.ts';
import { identity, canonicalLinks, draftLookup } from './records.ts';
import { blogPaths } from '../routes.ts';
import { type Fields, blank, ContentError, parseDraft, type Draft, type Asset } from '../content.ts';

type DocumentRow = {
  draft: Draft;
  version: number;
  released_version: number | null;
  updated_at: Date;
  share: string | null;
};
export async function list() {
  return (
    await db.query<{
      id: string;
      title: string;
      date: string;
      version: number;
      released_version: number | null;
      updated_at: Date;
      src: string;
    }>(`
    SELECT id,draft->'title'->>'de' AS title,draft->>'publishedAt' AS date,version,released_version,updated_at,
      COALESCE(draft#>>'{image,src,de}',draft->'image'->>'src') AS src FROM documents ORDER BY updated_at DESC`)
  ).rows;
}
export async function create() {
  const draft = blank();
  return transaction(async (c) => {
    await c.query('INSERT INTO documents(id,draft) VALUES($1,$2)', [draft.id, draft]);
    await identity(c, 'post', draft.id, draft);
    return draft.id;
  });
}
async function address(key: string, client: Pick<typeof db, 'query'> | import('pg').PoolClient) {
  const r = await client.query(
    `SELECT '/go/'||path share FROM route_claims r JOIN content_items i ON i.id=r.document_id WHERE i.origin='post' AND i.source_key=$1 AND namespace='go'`,
    [key]
  );
  return r.rows[0]?.share ?? null;
}
async function diagnostics(client: Pick<typeof db, 'query'> | import('pg').PoolClient, id: string) {
  const rows = await client.query(
    'SELECT locale,pointer,issue FROM content_refs WHERE source_id=$1 AND revision_id IS NULL AND issue IS NOT NULL ORDER BY locale,pointer',
    [id]
  );
  return rows.rows.map((x) => x.locale.toUpperCase() + ' ' + x.pointer + ' · ' + x.issue).join(' · ');
}
export async function loadDocument(id: string) {
  const document = (await db.query<DocumentRow>('SELECT * FROM documents WHERE id=$1', [id])).rows[0];
  const assets = (
    await db.query<Asset>(
      `SELECT a.id,a.name,a.width,a.height,a.mime,i.draft->'meta'->'alt' AS defaults FROM file_access a JOIN content_items i ON i.id=a.media_id
       WHERE (a.allowed AND NOT a.archived AND a.id=ANY($1)) OR a.id IN (
        SELECT f.id FROM file_access f WHERE f.mime IN ('image/png','image/webp','image/jpeg') AND f.allowed AND NOT f.archived ORDER BY created_at DESC,id LIMIT 6)
       ORDER BY created_at DESC,id`,
      [
        Array.from(
          JSON.stringify(document?.draft ?? {}).matchAll(/\/private\/([0-9a-f-]{36})/g),
          (m) => m[1]
        ).filter((x) => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x))
      ]
    )
  ).rows;
  const taken = (
    await db.query(
      `SELECT namespace, path FROM route_claims JOIN content_items i ON i.id=document_id WHERE namespace IN ('de','en') AND source_key<>$1 AND path LIKE 'blog/%'`,
      [id]
    )
  ).rows;
  if (document) document.share = await address(id, db);
  const identity =
    (await db.query("SELECT id FROM content_items WHERE origin='post' AND source_key=$1", [id])).rows[0]
      ?.id ?? '';
  // Show the draft source and the actual live source separately. Publication still resolves
  // a project through the selected release and never through these form options.
  const projects = (
    await db.query(
      `SELECT d.id,d.source_key key,d.draft->'title' title,d.version, r.version live,
       h.section->>'id' AS section, h.section#>'{video,src}' src
     FROM content_items d
     CROSS JOIN LATERAL (SELECT section FROM jsonb_array_elements(d.draft->'sections') section
                         WHERE section->>'type'='hero' LIMIT 1) h
     LEFT JOIN release_members m ON m.document_id=d.id AND m.release_id=(SELECT release_id FROM activations JOIN active_release USING(generation))
     LEFT JOIN core_revisions r ON r.id=m.revision_id
     WHERE d.kind='catalog' AND d.draft->>'project'='true' AND d.archived_at IS NULL
       AND d.draft->>'template'='standard' AND h.section#>'{video,src}' IS NOT NULL ORDER BY d.source_key`
    )
  ).rows as Fields[];
  const activeVideos = Object.fromEntries(
    (
      await db.query(
        "SELECT locale, post#>>'{teaserVideo,src}' src FROM published_documents WHERE document_id=$1",
        [id]
      )
    ).rows.map((x) => [x.locale, x.src])
  );
  return {
    document,
    projects,
    activeVideos,
    assets,
    identity,
    diagnostics: identity ? await diagnostics(db, identity) : '',
    taken: taken.map((t) => t.namespace + '/' + t.path),
    site: process.env.WEBSITE_ORIGIN ?? 'http://127.0.0.1:5183'
  };
}
export function save(id: string, data: FormData, release: boolean | 'check') {
  const raw = data.get('draft');
  if (typeof raw !== 'string' || raw.length > 1_000_000)
    throw new ContentError('Entwurf fehlt oder ist zu groß.');
  const draft = parseDraft(JSON.parse(raw));
  if (draft.id !== id) throw new ContentError('Falsche Beitrags-ID.');
  return transaction(async (c) => {
    const current = (
      await c.query('SELECT * FROM documents WHERE id=$1 AND version=$2 FOR UPDATE', [
        id,
        Number(data.get('version'))
      ])
    ).rows[0];
    if (!current)
      throw new ContentError(
        'Dieser Beitrag wurde inzwischen geändert. Änderungen exportieren und Seite neu laden.'
      );
    if (!same(draft.sections, current.draft.sections)) sectionKeys(draft.sections);
    const published = await address(id, c);
    blogPaths(draft, !!published, current.draft.slugs);
    const item = await identity(c, 'post', id, current.draft, current.version);
    const value = canonicalLinks(draft, item.id, await draftLookup(c)) as Draft;
    const row = (
      await c.query(
        'UPDATE documents SET draft=$2,version=version+1,updated_at=now() WHERE id=$1 RETURNING version,released_version',
        [id, value]
      )
    ).rows[0];
    const changed = await saveBlog(c, value, row.version);
    let candidate: string | undefined;
    if (release) {
      candidate = await prepare(c, [{ id: changed.id, version: row.version }]);
      if (release === true) await activate(c, candidate);
    }
    return {
      version: row.version,
      released: release === true ? row.version : row.released_version,
      share: await address(id, c),
      candidate: release === 'check' ? candidate : undefined,
      diagnostics: await diagnostics(c, item.id),
      draft: value
    };
  });
}
