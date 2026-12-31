import type { Fields } from '../content.ts';
import { requireValue, uuid, type Client } from './records.ts';

// Only return loader metadata and private file URLs from already registered
// geometries. Do not fetch a URL supplied by a form, a kit or a manifest.
export async function geometry(c: Client, id: string) {
  const {
    rows: [obj]
  } = await c.query(
    `SELECT CASE WHEN o.draft ? 'modelId' THEN k.draft ELSE o.draft END data
   FROM content_items o LEFT JOIN content_items m ON m.id::text=o.draft->>'modelId'
   LEFT JOIN content_items k ON k.id::text=m.draft->>'kitId' AND k.archived_at IS NULL
   WHERE o.id=$1 AND o.archived_at IS NULL AND (o.draft->>'spatial'='object' OR o.draft->>'domain'='kit')`,
    [uuid.parse(id)]
  );
  const d = obj?.data as Fields;
  requireValue(d, 'Geometrie fehlt');
  const kit = d.domain === 'kit';
  const geometry = kit ? { ...d.base.geometry, preview: d.scene } : d.geometry;
  const files = [];
  const used = new Set<string>();
  for (const [role, title] of [
    ['preview', 'Vorschau'],
    ['low', 'Standard'],
    ['high', 'Hohe Auflösung']
  ]) {
    const r = geometry[role];
    if (!r) continue;
    const {
      rows: [asset]
    } = await c.query(
      `SELECT a.id,a.name,a.digest,a.spec->>'size' bytes FROM file_access a
       WHERE a.id=${kit ? '$1' : "(SELECT (draft->>'fileId')::uuid FROM content_items WHERE id=$1 AND draft->>'spatial'='resource')"}
       AND a.allowed AND a.mime='model/gltf-binary'`,
      [kit ? d.files[role === 'preview' ? 'scene' : role]?.fileId : r.url.assetId]
    );
    if (!asset || used.has(asset.id)) continue;
    used.add(asset.id);
    files.push({
      role: title,
      name: asset.name,
      bytes: asset.bytes,
      resource: {
        url: '/private/' + asset.id,
        format: 'glb',
        revision: asset.digest,
        requirements: r.requirements
      }
    });
  }
  requireValue(files.length, 'Keine lesbare 3D-Datei zugeordnet.');
  return { files };
}
