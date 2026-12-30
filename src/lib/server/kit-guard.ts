import { type Client, requireValue } from './records.ts';
import { checksum, safePath } from './domain-files.ts';
import { mediaDirectory } from './db.ts';
export async function verifyKits(c: Client, release: string) {
  const kits = (
    await c.query(
      "SELECT r.document_id,r.version,r.snapshot FROM release_members m JOIN core_revisions r ON r.id=m.revision_id WHERE m.release_id=$1 AND r.kind='object' AND r.snapshot->>'domain'='kit'",
      [release]
    )
  ).rows;
  if (!kits.length) return;
  const checked = await c.query(
    'SELECT k.document_id FROM approved_kits k JOIN core_revisions r USING(document_id,version) JOIN release_members m ON m.revision_id=r.id AND m.release_id=$1 WHERE k.witness=r.snapshot',
    [release]
  );
  requireValue(
    checked.rowCount === kits.length,
    'Bausatz · Geometrie, PDF-Version, Vorschauseiten und Exporte gemeinsam prüfen'
  );
  const refs = kits.flatMap((k) =>
    Object.entries(k.snapshot.files).map(([role, f]: [string, any]) => ({
      ...f,
      role,
      source: k.snapshot.source
    }))
  );
  const files = new Map(
    (await c.query('SELECT * FROM file_access WHERE id=ANY($1)', [refs.map((r) => r.fileId)])).rows.map(
      (f) => [f.id, f]
    )
  );
  for (const r of refs) {
    const f = files.get(r.fileId),
      label = r.source + ' · ' + r.role;
    requireValue(
      f && f.media_id === r.mediaId && f.allowed && f.spec.domainRole === r.role,
      label + ' · Datei fehlt oder ist gesperrt'
    );
    if (['inspection', 'csv', 'xml', 'pdf'].includes(r.role))
      requireValue(
        (await checksum(await safePath(mediaDirectory(), f.storage_key)).catch(() => null)) === f.digest,
        label + ' · Dateiprüfsumme'
      );
  }
}
