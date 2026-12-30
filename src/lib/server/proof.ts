import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';
import { digest, requireValue, type Client } from './records.ts';
import { transaction } from './db.ts';
import { bytes } from './media.ts';
import { frame } from './frame.ts';
import type { Locale } from '../content.ts';
export const previewOwner = new AsyncLocalStorage<string>();
export function ownerId(locals: object) {
  const id = (locals as { ownerSession?: string }).ownerSession;
  requireValue(id, 'Sitzung abgelaufen');
  return id;
}
export async function bindProof(c: Client, id: string, owner: string) {
  await c.query('DELETE FROM studio_preview WHERE expires_at<now()');
  await c.query(
    `INSERT INTO studio_preview SELECT id,$2,sealed_at+interval '10 minutes' FROM releases WHERE id=$1`,
    [id, owner]
  );
}
export async function grant(c: Client, id: string, owner: string) {
  // The initial draft is based on generation zero, before active_release has a row.
  const r = await c.query(
    `SELECT FROM studio_preview p JOIN session s ON s.id=p.owner_session JOIN releases r ON r.id=p.release_id
 WHERE release_id=$1 AND owner_session=$2 AND p.expires_at>clock_timestamp() AND s."expiresAt">clock_timestamp()
 AND r.digest=release_manifest(r.id) AND r.base_generation=coalesce((SELECT generation FROM active_release),0) FOR SHARE OF p,s`,
    [id, owner]
  );

  requireValue(r.rowCount, 'Vorschau abgelaufen oder veraltet. Neu prüfen.');
}
export async function issue(c: Client, id: string, owner: string, document: string, l: Locale) {
  await grant(c, id, owner);
  const { rows } = await c.query(
    'SELECT path FROM release_routes WHERE release_id=$1 AND document_id=$2 AND locale=$3',
    [id, document, l]
  );
  requireValue(rows[0], 'Keine Route');
  const token = randomBytes(32).toString('base64url');
  await c.query(
    `INSERT INTO preview_tickets VALUES($1,$2,$3,$4,clock_timestamp()+interval '30 seconds')`,
    [digest(token), id, l, rows[0].path]
  );
  return { token, path: rows[0].path };
}
export async function redeem(token: string, l: Locale, path: string | null) {
  if (!/^[a-zA-Z0-9_-]{43}$/.test(token) || path === null) return;
  return transaction(async (c) => {
    const t = (
      await c.query(
        `DELETE FROM preview_tickets t USING studio_preview p,session s
 WHERE ticket_hash=$1 AND t.locale=$2 AND t.path=$3 AND t.expires_at>clock_timestamp()
 AND p.release_id=t.release_id AND p.expires_at>clock_timestamp()
 AND s.id=p.owner_session AND s."expiresAt">clock_timestamp() RETURNING t.release_id,p.owner_session`,
        [digest(token), l, path]
      )
    ).rows[0];
    if (!t) return;
    await grant(c, t.release_id, t.owner_session);
    const rows = await c.query(
      `SELECT m.kind,r.path,o.payload,o.image_mime FROM release_outputs o JOIN release_members m USING(release_id,document_id)
 LEFT JOIN release_routes r USING(release_id,document_id,locale)
 WHERE o.release_id=$1 AND o.locale=$2 AND (m.kind IN ('post','menu') OR r.path=$3 OR ($3 IN ('modellbau','model-making') AND o.payload->>'id'='brick-design') OR ($3 IN ('werkstatt','workshop') AND o.payload->>'id'='vw-t3-california'))
 ORDER BY o.article_date DESC,o.payload->>'id' COLLATE "C"`,
      [t.release_id, l, path]
    );
    const pack = frame(rows.rows, path);
    const model = pack.content?.model;
    if (model) {
      const file = (
        await c.query("SELECT * FROM file_access WHERE id=$1 AND mime='application/json' AND allowed", [
          new URL(model.inventory).pathname.split('/').pop()
        ])
      ).rows[0];
      requireValue(file, 'Teileliste nicht verfügbar');
      model.previewInspection = JSON.parse((await bytes(file)).toString());
    }
    return pack;
  });
}
