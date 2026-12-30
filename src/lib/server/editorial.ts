import { db, transaction } from './db.ts';
import { publish } from './publication.ts';
import { blank, ContentError, parseDraft, type Draft, type Asset } from '../content.ts';

type DocumentRow = { draft: Draft; version: number; released_version: number | null; updated_at: Date };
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
  await db.query('INSERT INTO documents(id,draft) VALUES($1,$2)', [draft.id, draft]);
  return draft.id;
}
export async function loadDocument(id: string) {
  const document = (await db.query<DocumentRow>('SELECT * FROM documents WHERE id=$1', [id])).rows[0];
  const assets = (
    await db.query<Asset>('SELECT id,name,width,height,mime FROM assets ORDER BY created_at DESC')
  ).rows;
  return { document, assets };
}
export function save(id: string, data: FormData, release: boolean) {
  const raw = data.get('draft');
  if (typeof raw !== 'string' || raw.length > 1_000_000)
    throw new ContentError('Entwurf fehlt oder ist zu groß.');
  const draft = parseDraft(JSON.parse(raw));
  if (draft.id !== id) throw new ContentError('Falsche Beitrags-ID.');
  return transaction(async (client) => {
    const row = (
      await client.query<{ version: number; released_version: number | null }>(
        `
      UPDATE documents SET draft=$3,version=version+1,updated_at=now()
      WHERE id=$1 AND version=$2 RETURNING version,released_version`,
        [id, Number(data.get('version')), draft]
      )
    ).rows[0];
    if (!row)
      throw new ContentError(
        'Dieser Beitrag wurde inzwischen geändert. Änderungen exportieren und Seite neu laden.'
      );
    if (release) await publish(client, draft, row.version);
    return { version: row.version, released: release ? row.version : row.released_version };
  });
}
