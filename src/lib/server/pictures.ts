import sharp from 'sharp';
import { z } from 'zod';
import { bytes, prepareImage, type Prepared, type Stored } from './media.ts';
import { requireValue, change, freeze, uuid, type Client, type Item, digest } from './records.ts';
import type { Fields } from '../content.ts';
import type { AssetRow } from './posts.ts';
import type { Projection } from './projection.ts';
import { isPhoto } from '../library.ts';
export const variantRoles = ['width', 'thumbnail', 'crop', 'portrait', 'dark', 'format'] as const;
export type Relation = {
  source: string;
  file: string;
  role: (typeof variantRoles)[number];
  proof: 'editor' | 'model' | 'scaled';
};
const eligible = (a: Fields) =>
  a &&
  isPhoto(a.mime) &&
  a.width > 0 &&
  a.height > 0 &&
  (!a.spec?.domainRole || a.spec.domainRole === 'photo') &&
  !a.spec?.technical &&
  !a.recipe?.page &&
  !/(?:loghdr|shadow|texture|atlas|normal|roughness|mask|radiance|\bhdr\b)/i.test(a.name);
export async function derive(p: Prepared) {
  if (!eligible(p.asset) || p.asset.width < 641) return [];
  const out: Prepared[] = [];
  for (const width of [400, 800, 1280]) {
    if (width >= p.asset.width * 0.88) continue;
    const resized = await sharp(p.data)
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer();
    out.push(await prepareImage(resized, p.asset.name.slice(0, 89) + ' · ' + width + '.webp'));
  }
  return out;
}
async function difference(a: Stored, b: Stored, thumbnail = false) {
  const thumb = async (f: Stored) =>
    sharp(await bytes(f))
      .resize(40, 40, { fit: 'fill' })
      .ensureAlpha()
      .raw()
      .toBuffer();
  const [x, y] = await Promise.all([thumb(a), thumb(b)]);
  // Transparent pixels may contain arbitrary RGB. Test visible channels on both grounds.
  const distances = [0, 255].map((bg) => {
    const channel = (p: Buffer, i: number) => bg + ((p[i] - bg) * p[i - (i % 4) + 3]) / 255;
    return Math.sqrt(
      x.reduce((s, n, i) => (i % 4 === 3 ? s : s + (channel(x, i) - channel(y, i)) ** 2), 0) /
        (x.length * 0.75)
    );
  });
  return thumbnail ? Math.min(...distances) : Math.max(...distances);
}
const aspect = (a: Fields, b: Fields) =>
  Math.abs((a.width * b.height) / (a.height * b.width) - 1) < 0.006;
async function review(a: Stored, b: Stored, thumbnail = false) {
  if (!eligible(a) || !eligible(b) || !aspect(a, b) || b.width >= a.width)
    return 'Abmessungen, Profil oder Ausschnitt';
  return (await difference(a, b, thumbnail)) > 8 ? 'Bildinhalt weicht ab' : '';
}
async function write(c: Client, m: Item, variants: Relation[]) {
  const d = { ...m.draft, variants };
  if (!variants.length) delete (d as Fields).variants;
  const saved = await change(c, m, d);
  await freeze(c, saved);
  return { id: saved.id, version: saved.version };
}
export async function group(c: Client, input: unknown) {
  const op = z
    .strictObject({
      action: z.literal('group'),
      id: uuid,
      version: z.int().positive(),
      source: z.uuid(),
      file: z.uuid(),
      role: z.enum([...variantRoles, 'detach'])
    })
    .parse(input);
  await c.query('SELECT pg_advisory_xact_lock(40901)');
  const m = (
    await c.query("SELECT * FROM content_items WHERE id=$1 AND kind='media' FOR UPDATE", [op.id])
  ).rows[0];
  requireValue(m && m.version === op.version, 'Versionskonflikt · Bilder erneut prüfen');
  const list: Relation[] = m.draft.variants ?? [],
    others = list.filter((x) => x.file !== op.file);
  if (op.role === 'detach') requireValue(others.length !== list.length, 'Variante fehlt');
  else {
    const files = (
      await c.query(
        "SELECT f.* FROM file_access f WHERE f.id=ANY($1) AND allowed AND NOT archived AND NOT EXISTS(SELECT FROM content_refs r JOIN content_items d ON r.source_id=d.id WHERE r.file_id=f.id AND (d.kind IN ('resource','scene') OR r.role IN ('paper','page')))",
        [[op.source, op.file]]
      )
    ).rows;
    const a = files.find((x) => x.id === op.source),
      b = files.find((x) => x.id === op.file);
    requireValue(
      a &&
        b &&
        a.media_id === m.id &&
        b.media_id !== m.id &&
        eligible(a) &&
        eligible(b) &&
        !a.source_file &&
        (!b.source_file || b.source_file === a.id),
      'Nur eigenständige redaktionelle Motive zuordnen'
    );
    requireValue(
      !(
        await c.query(
          "SELECT FROM image_links WHERE (file_id=$1 AND owner<>$2) OR file_id=$3 OR (source_id=$1 AND proof<>'scaled')",
          [b.id, m.id, a.id]
        )
      ).rowCount,
      'Bereits gruppiert. Zuerst trennen.'
    );
    if (op.role === 'width')
      requireValue(
        !(await review(a, b)),
        'Keine passende kleinere Breite. Ausschnitt separat zuordnen.'
      );
    if (op.role === 'format')
      requireValue(
        a.mime !== b.mime && aspect(a, b) && (await difference(a, b)) < 8,
        'Anderes Format desselben Motivs erwartet'
      );
    others.push({ source: a.id, file: b.id, role: op.role, proof: 'editor' });
  }
  return write(c, m, others);
}
export async function imagePlan(c: Client, apply?: string) {
  if (apply) await c.query('SELECT pg_advisory_xact_lock(40901)');
  const pairs = (
    await c.query(`SELECT r.file_id src,t.role,t.file_id dst,count(*)::int uses
 FROM content_refs r JOIN content_refs t ON t.source_id=r.source_id AND t.locale=r.locale AND t.revision_id IS NULL AND t.pointer=regexp_replace(r.pointer,'/src$','/'||t.role)
 JOIN content_items d ON d.id=r.source_id WHERE r.revision_id IS NULL AND d.draft->>'domain'='model' AND r.role='src' AND t.role IN ('small','thumbnail') AND r.locale='de'
 GROUP BY 1,2,3 ORDER BY 1,2,3`)
  ).rows;
  const assets = new Map(
    (
      await c.query(
        `SELECT a.*,m.draft,m.version FROM file_access a JOIN content_items m ON m.id=a.media_id`
      )
    ).rows.map((x) => [x.id, x])
  );
  const existing = (await c.query('SELECT * FROM image_links')).rows;
  const groups = new Map<string, Relation[]>(),
    report = [];
  for (const p of pairs) {
    const a = assets.get(p.src),
      b = assets.get(p.dst),
      role = p.role === 'small' ? 'width' : 'thumbnail';
    const previous = existing.find((x) => x.file_id === p.dst);
    const reason = previous
      ? previous.source_id === p.src && previous.role === role
        ? 'zugeordnet'
        : 'andere Zuordnung'
      : !a?.allowed ||
          !b?.allowed ||
          a.archived ||
          b.archived ||
          a.source_file ||
          a.media_id === b.media_id
        ? 'gesperrt oder unpassend'
        : await review(a, b, role === 'thumbnail');
    report.push({
      ...p,
      reason,
      name: a?.name,
      variant: b?.name,
      version: a?.version,
      hash: a?.digest,
      other: b?.digest
    });
    if (!reason) {
      const list = groups.get(a.media_id) ?? [...(a.draft.variants ?? [])];
      list.push({ source: p.src, file: p.dst, role, proof: 'model' });
      groups.set(a.media_id, list);
    }
  }
  const signature = digest(report),
    selection = [];
  if (apply) {
    requireValue(signature === apply, 'Bildbestand verändert');
    for (const [id, list] of groups) {
      const m = (await c.query('SELECT * FROM content_items WHERE id=$1 FOR UPDATE', [id])).rows[0];
      requireValue(m.version === assets.get(list.at(-1)!.source).version, 'Versionskonflikt');
      selection.push(await write(c, m, list));
    }
  }
  return {
    signature,
    uses: pairs.filter((x) => x.role === 'small').reduce((n, x) => n + x.uses, 0),
    originals: new Set(pairs.map((x) => x.src)).size,
    widths: pairs.filter((x) => x.role === 'small').length,
    thumbnails: pairs.filter((x) => x.role === 'thumbnail').length,
    changes: groups.size,
    uncertain: report.filter((x) => x.reason && x.reason !== 'zugeordnet'),
    selection,
    report
  };
}
export function attachImages(out: Projection[], items: Item[], assets: Map<string, AssetRow>) {
  const map = new Map<string, AssetRow[]>(),
    ids = new Set(items.map((x) => x.id));
  for (const m of items)
    if (m.kind === 'media')
      for (const v of (m.draft.variants ?? []) as Relation[]) {
        if (v.role !== 'width') continue;
        const a = assets.get(v.source),
          b = assets.get(v.file);
        if (
          !a ||
          !b ||
          a.media_id !== m.id ||
          !ids.has(b.media_id) ||
          b.blocked_at ||
          !eligible(a) ||
          !eligible(b) ||
          !aspect(a, b) ||
          b.width >= a.width
        )
          continue;
        const options = map.get(a.id) ?? [];
        options.push(b);
        map.set(a.id, options);
      }
  const prefix = process.env.ORIGIN + '/media/';
  for (const o of out) {
    if (!['page', 'catalog', 'post'].includes(o.item.kind)) continue;
    const seen = new Set<object>();
    function walk(x: Fields, path: string, profile = 'article') {
      if (!x || typeof x !== 'object' || seen.has(x)) return;
      seen.add(x);
      if (x.type === 'hero' || x.type === 'image') profile = 'hero';
      if (['carousel', 'cardGrid', 'features'].includes(x.type)) profile = 'card';
      if (x.media?.document || x.kind === 'document' || x.type === 'comparison') return;
      const photo = typeof x.src === 'string' && typeof x.alt === 'string' && x.src.startsWith(prefix);
      const card = typeof x.image === 'string' && x.image.startsWith(prefix) && x.href;
      const id = photo ? x.src.slice(prefix.length) : card ? x.image.slice(prefix.length) : '';
      const original = assets.get(id),
        options = map.get(id);
      if (original && options?.length && o.files.some((f) => f.file === id)) {
        const small = profile === 'card' || card;
        const rows = [...new Map([...options, original].map((a) => [a.width, a])).values()].sort(
          (a, b) => a.width - b.width
        );
        const included = small ? rows.filter((a) => a.width <= 960) : rows;
        if (included.length < 2) included.splice(0, included.length, ...rows);
        const sizes = small
          ? '(max-width: 640px) 94vw, (max-width: 1000px) 46vw, 360px'
          : profile === 'hero'
            ? '100vw'
            : '(max-width: 900px) 96vw, 800px';
        const srcset = included.map((a) => prefix + a.id + ' ' + a.width + 'w').join(', ');
        if (photo) {
          x.srcset = srcset;
          x.sizes = sizes;
          x.width = original.width;
          x.height = original.height;
        } else {
          x.imageSrcset = srcset;
          x.imageSizes = sizes;
        }
        for (const a of included)
          if (a !== original)
            o.files.push({
              pointer: path + '/width/' + a.width,
              role: 'width',
              file: a.id,
              medium: a.media_id
            });
      }
      for (const [key, value] of Object.entries(x))
        if (
          !['base', 'scene', 'guide', 'geometry', 'embedded'].includes(key) &&
          value &&
          typeof value === 'object'
        )
          walk(value, path + '/' + key, profile);
    }
    walk(o.payload, '');
  }
}
