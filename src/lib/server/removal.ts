import { lstat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { digest, requireValue, uuid, type Client } from './records.ts';
import { transaction, mediaDirectory } from './db.ts';
import { verifyBytes } from './media.ts';
import { isPhoto } from '../library.ts';
import type { Fields } from '../content.ts';

export async function deletion(c: Client, id: string) {
  const m = (await c.query("SELECT * FROM content_items WHERE id=$1 AND kind='media'", [uuid.parse(id)]))
    .rows[0];
  requireValue(m, 'Medium fehlt');
  const all = (
    await c.query(
      `SELECT f.*,d.origin,d.version,EXISTS(SELECT FROM source_assets WHERE file_id=f.id UNION ALL SELECT FROM domain_files WHERE file_id=f.id) imported
 FROM file_access f JOIN content_items d ON d.id=f.media_id
 WHERE f.media_id=$1 OR f.source_file IN(SELECT id FROM assets WHERE media_id=$1) ORDER BY f.id`,
      [id]
    )
  ).rows;
  const files = all.map((a) => a.id),
    media = [...new Set(all.map((a) => a.media_id))];
  const problems: { why: string; link?: string }[] = [];
  const block = (why: string, link?: string) => problems.push({ why, link });
  if (!all.length) block('Dateien fehlen');
  const entries = [];
  for (const a of all) {
    if (
      !isPhoto(a.mime) ||
      a.spec?.domainRole ||
      a.spec?.technical ||
      a.recipe?.page ||
      (a.source_file && a.recipe?.kind !== 'width')
    )
      block('Technische Ressource oder Dokumentseite');
    if (a.media_id === id && a.source_file) block('Ableitung · Ursprungsmotiv öffnen');
    if (a.imported || a.origin !== 'media' || !z.uuidv4().safeParse(a.storage_key).success)
      block('Importbeleg oder gemeinsamer Speicher');
    if (a.released_at) block('Bereits öffentliche URL');
    if (a.archived || a.blocked_at) block('Archivierte oder gesperrte Datei');
    let size = 0;
    try {
      const info = await lstat(await verifyBytes(a));
      if (info.nlink !== 1) block('Geteilte Datei');
      size = info.size;
    } catch {
      block('Datei fehlt oder wurde verändert');
    }
    entries.push({
      name: a.name,
      file: a.id,
      version: a.version,
      derived: !!a.source_file,
      size,
      allowed: a.allowed
    });
  }
  if (
    (
      await c.query(
        'SELECT FROM assets WHERE (media_id=ANY($1) OR storage_key=ANY($2) OR id IN(SELECT source_file FROM file_facts WHERE file_id=ANY($3))) AND NOT id=ANY($3)',
        [media, all.map((a) => a.storage_key), files]
      )
    ).rowCount
  )
    block('Weitere Fassungen oder geteilte Ableitung');
  // Check raw trees as well as relational links, including archived, inactive and unindexed values.
  const rows = await c.query(
    `WITH refs AS (
 SELECT id,kind,source_key,draft data,version,'Entwurf' stage FROM content_items WHERE NOT id=ANY($1)
 UNION ALL SELECT d.id,d.kind,d.source_key,r.snapshot,r.version,'Revision' FROM core_revisions r JOIN content_items d ON d.id=r.document_id WHERE NOT d.id=ANY($1)
 UNION ALL SELECT null,'post',id,draft,version,'Blog' FROM documents
 UNION ALL SELECT null,'post',document_id,snapshot,version,'Blogrevision' FROM document_revisions)
 SELECT DISTINCT id,kind,source_key,version,stage FROM refs WHERE data::text LIKE ANY($2) ORDER BY source_key,version`,
    [media, [...files, ...media].map((x) => '%' + x + '%')]
  );
  for (const x of rows.rows) {
    const link =
      x.kind === 'post'
        ? '/editor/' + x.source_key
        : x.kind === 'media'
          ? '/medien?id=' + x.id
          : x.kind === 'menu'
            ? '/navigation?id=' + x.id
            : '/seiten?id=' + x.id;
    block(x.stage + ' · ' + x.source_key + ' · V' + x.version, link);
  }
  for (const r of (
    await c.query(
      `SELECT DISTINCT d.source_key,f.source_version,f.locale,f.pointer,f.role
 FROM content_refs f JOIN content_items d ON d.id=f.source_id WHERE NOT f.source_id=ANY($1) AND (f.file_id=ANY($2) OR f.target_id=ANY($1))`,
      [media, files]
    )
  ).rows)
    block(
      r.source_key +
        ' · ' +
        r.locale.toUpperCase() +
        ' · V' +
        r.source_version +
        ' · ' +
        r.role +
        ' ' +
        r.pointer
    );
  for (const r of (
    await c.query(
      `SELECT DISTINCT m.release_id,a.generation FROM release_members m LEFT JOIN activations a USING(release_id)
 WHERE m.document_id=ANY($1) OR m.release_id IN(SELECT release_id FROM release_files WHERE file_id=ANY($2))`,
      [media, files]
    )
  ).rows)
    block(
      r.generation ? 'Freigabe #' + r.generation : 'Kandidat ' + r.release_id,
      '/medien/freigaben?file=' + files[0]
    );
  return {
    id,
    version: m.version,
    entries,
    problems,
    total: entries.reduce((a, b) => a + b.size, 0),
    signature: digest([id, m.version, entries, problems])
  };
}

export async function cleanup(only?: string) {
  return transaction(async (c) => {
    const rows = (
      await c.query(
        'SELECT * FROM retired_files WHERE cleaned_at IS NULL AND ($1::uuid IS NULL OR medium=$1) ORDER BY file_id FOR UPDATE',
        [only ?? null]
      )
    ).rows;
    for (const r of rows) {
      const key = z.uuidv4().parse(r.storage_key),
        file = join(mediaDirectory(), key);
      requireValue(
        !(await c.query('SELECT FROM assets WHERE storage_key=$1', [key])).rowCount,
        'Speicher erneut belegt'
      );
      try {
        const info = await lstat(file);
        requireValue(info.isFile() && info.nlink === 1, 'Geteilte Datei');
        await verifyBytes(r);
        await unlink(file);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      }
      await c.query(
        'UPDATE retired_files SET cleaned_at=clock_timestamp(),digest=NULL WHERE file_id=$1',
        [r.file_id]
      );
    }
    return { cleaned: rows.length };
  });
}
export async function erase(input: unknown, interrupt = false) {
  const op = z
    .strictObject({
      action: z.literal('delete'),
      id: uuid,
      version: z.int().positive(),
      signature: z.string().length(64)
    })
    .parse(input);
  const media = await transaction(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(40404)');
    await c.query(
      'LOCK TABLE content_items,documents,core_revisions,document_revisions,assets,file_facts,content_refs,release_members,release_files,source_assets,domain_files IN SHARE ROW EXCLUSIVE MODE'
    );
    const plan = await deletion(c, op.id);
    requireValue(
      !plan.problems.length && plan.version === op.version && plan.signature === op.signature,
      'Versionskonflikt oder Verwendung · Löschprüfung erneuern'
    );
    const files = plan.entries.map((x) => x.file);
    const ids = (
      await c.query(
        'INSERT INTO retired_files(file_id,medium,storage_key,digest) SELECT id,media_id,storage_key::uuid,digest FROM assets WHERE id=ANY($1) RETURNING medium',
        [files]
      )
    ).rows.map((r) => r.medium as string);
    await c.query('DELETE FROM content_refs WHERE source_id=ANY($1)', [ids]);
    await c.query('DELETE FROM file_facts WHERE file_id=ANY($1)', [files]);
    await c.query('DELETE FROM assets WHERE id=ANY($1)', [files]);
    await c.query("DELETE FROM core_revisions WHERE kind='media' AND document_id=ANY($1)", [ids]);
    await c.query("DELETE FROM content_items WHERE kind='media' AND id=ANY($1)", [ids]);
    return ids;
  });
  if (interrupt) throw Error('interrupt: cleanup');
  try {
    for (const id of new Set(media)) await cleanup(id);
  } catch {
    return { pending: true };
  }
  return { pending: false };
}
