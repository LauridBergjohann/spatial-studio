import type { PoolClient } from 'pg';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ContentError, locales, type Draft, type Fields, type Locale } from '../content.ts';
import { tree, type Position, parseLink, type Lookup, claim, internal } from '../routes.ts';
import { z } from 'zod';

export type Client = PoolClient;
export type Kind = 'post' | 'page' | 'catalog' | 'menu' | 'resource' | 'object' | 'scene' | 'media';
export type Item = {
  id: string;
  kind: Kind;
  version: number;
  format: number;
  source_key: string;
  origin: string;
  draft: Fields;
  revision_id?: string;
};
export type Edge = {
  locale: Locale;
  pointer: string;
  role: string;
  target?: string;
  anchor?: string;
  file?: string;
  medium?: string;
  issue?: string;
};
export const digest = (obj: unknown) => createHash('sha256').update(JSON.stringify(obj)).digest('hex');
export function requireValue(test: unknown, msg: string): asserts test {
  if (!test) throw new ContentError(msg);
}
export async function identity(
  c: Client,
  kind: Kind,
  key: string,
  draft: Fields,
  version = 1,
  format = 2,
  origin: string = kind,
  seed?: { id: string; hash: string }
): Promise<Item> {
  const hash = digest([kind, origin, key, draft, version]);
  if (seed) requireValue(seed.hash === hash, 'Quelle geändert ' + key);
  const {
    rows: [found]
  } = await c.query('SELECT * FROM content_items WHERE origin=$1 AND source_key=$2', [origin, key]);
  if (found) {
    requireValue(found.kind === kind && (!seed || found.id === seed.id), 'Identitätskonflikt ' + key);
    return found;
  }
  return (
    await c.query(
      `INSERT INTO content_items(id,kind,origin,source_key,version,format,draft,source_hash)
 VALUES(coalesce($1::uuid,uuidv7()),$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [seed?.id, kind, origin, key, version, format, draft, hash]
    )
  ).rows[0];
}
export async function change(
  c: Client,
  item: Item,
  draft: Fields,
  version = item.version + 1
): Promise<Item> {
  const changed = (
    await c.query(
      `UPDATE content_items SET version=$3,draft=$4,format=2 WHERE id=$1 AND version=$2 AND version<$3 RETURNING *`,
      [item.id, item.version, version, draft]
    )
  ).rows[0];
  requireValue(changed, 'Versionskonflikt ' + item.source_key);
  return changed;
}
export async function freeze(
  c: Client,
  item: Item,
  legacy?: { id: string; released_at: Date }
): Promise<Item> {
  const { id, version, kind, draft, format } = item;
  const old = (
    await c.query('SELECT * FROM core_revisions WHERE document_id=$1 AND version=$2', [id, version])
  ).rows[0];
  if (old) {
    requireValue(
      (!legacy || old.id === legacy.id) &&
        isDeepStrictEqual(old.snapshot, JSON.parse(JSON.stringify(draft))) &&
        old.format === format,
      'Abweichende Revision ' + item.source_key
    );
    return { ...item, revision_id: old.id };
  }
  let rid = legacy?.id;
  if (kind === 'post' && !legacy) {
    const res = await c.query(
      'INSERT INTO document_revisions(document_id,version,snapshot) VALUES($1,$2,$3) RETURNING id',
      [item.source_key, version, draft]
    );
    rid = res.rows[0].id;
  }
  const result = await c.query(
    `INSERT INTO core_revisions(id,document_id,version,kind,snapshot,format,created_at)
 VALUES(coalesce($1::bigint,nextval('document_revisions_id_seq')),$2,$3,$4,$5,$6,coalesce($7,now())) RETURNING id`,
    [rid, id, version, kind, draft, format, legacy?.released_at]
  );
  return { ...item, revision_id: result.rows[0].id };
}
export const isPage = (x: Item) => x.kind === 'page' || (x.kind === 'catalog' && !!x.draft.pageSpec);
export const original = (x: Item): Fields =>
  x.kind === 'catalog' && x.draft.pageSpec ? x.draft.basis : x.draft;
export function lookup(items: Item[], prior: Parameters<typeof claim>[1][]): Lookup {
  const keys = new Map<string, string>(),
    claims = new Map<string, string>(),
    paths = new Map();
  for (const x of items) {
    if (!['media', 'scene', 'resource', 'object', 'menu'].includes(x.kind)) {
      requireValue(
        !keys.has(x.source_key) || keys.get(x.source_key) === x.id,
        'Mehrdeutige ID ' + x.source_key
      );
      keys.set(x.source_key, x.id);
    }
    if (!isPage(x) && x.draft.slugs) paths.set(x.id, x.draft.slugs);
  }
  for (const cl of prior) claim(claims, cl);
  return { keys, claims, paths };
}
// Resolve each ancestry chain independently. A half-finished sibling must not poison the index.
export function referenceIndex(items: Item[], prior: Parameters<typeof claim>[1][]) {
  const refs = lookup(items, prior),
    positions = new Map<string, Position>(),
    unclaimed = new Map<string, Item[]>();
  refs.ambiguous = new Map();
  for (const x of items) if (isPage(x) && x.draft.position) positions.set(x.id, x.draft.position);
  for (const x of items) {
    if (isPage(x)) {
      const branch = new Map<string, Position>();
      let id: string | undefined = x.id;
      while (id && !branch.has(id)) {
        const p: Position | undefined = positions.get(id);
        if (!p) break;
        branch.set(id, p);
        id = p.parentId;
      }
      try {
        tree(branch, refs.paths, refs.keys.get('blog'));
      } catch {
        refs.paths.delete(x.id);
      }
    }
    for (const l of locales) {
      const slug = refs.paths.get(x.id)?.[l];
      if (typeof slug !== 'string') continue;
      const key = l + ':' + slug;
      if (!refs.claims.has(key)) unclaimed.set(key, [...(unclaimed.get(key) ?? []), x]);
    }
  }
  for (const [key, choices] of unclaimed) {
    if (choices.length === 1) refs.claims.set(key, choices[0].id);
    else
      refs.ambiguous.set(
        key,
        choices.map((x) => ({ id: x.id, key: x.source_key })).sort((a, b) => a.key.localeCompare(b.key))
      );
  }
  return refs;
}
export async function draftLookup(c: Client) {
  return referenceIndex(
    (await c.query('SELECT * FROM content_items')).rows,
    (await c.query('SELECT * FROM route_claims')).rows
  );
}
// Decode only fields that carry references. Arbitrary extension strings remain untouched.
export function canonicalLinks(data: Fields, owner: string, index: Lookup) {
  function walk(v: any, lang: Locale = 'de'): any {
    if (Array.isArray(v)) return v.map((x) => walk(x, lang));
    if (!v || typeof v !== 'object') return v;
    return Object.fromEntries(
      Object.entries(v).map(([k, val]) => {
        if (k === 'href') {
          try {
            if (val && typeof val === 'object' && 'de' in val && 'en' in val) {
              return [
                k,
                { de: parseLink(val.de, index, 'de', owner), en: parseLink(val.en, index, 'en', owner) }
              ];
            }
            return [k, parseLink(val, index, lang, owner)];
          } catch {
            return [k, val];
          }
        }
        return [k, walk(val, k === 'en' ? 'en' : lang)];
      })
    );
  }
  return walk(data);
}
export async function indexRefs(c: Client, item: Item, refs: Edge[]) {
  const revision = item.revision_id ?? null;
  // Serialize deletion + replacement for this projection, including the first insert.
  if (revision) await c.query('SELECT id FROM core_revisions WHERE id=$1 FOR NO KEY UPDATE', [revision]);
  else
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 42))', [
      item.id + ':' + (revision ?? 'draft')
    ]);
  await c.query('DELETE FROM content_refs WHERE source_id=$1 AND revision_id IS NOT DISTINCT FROM $2', [
    item.id,
    revision
  ]);
  if (!refs.length) return;
  await c.query(
    `INSERT INTO content_refs(source_id,source_version,revision_id,locale,pointer,role,target_id,anchor,media_id,file_id,issue)
 SELECT $1,$2,$3,locale,pointer,role,target,anchor,medium,file,issue FROM jsonb_to_recordset($4::jsonb)
 AS e(locale text,pointer text,role text,target uuid,anchor text,medium uuid,file uuid,issue text)`,
    [item.id, item.version, revision, JSON.stringify(refs)]
  );
}
export const uuid = z.uuidv7();
export const fileRef = z.strictObject({ mediaId: uuid, fileId: z.uuid() });
const pair = z.object({ de: z.string(), en: z.string() });
const section = z.looseObject({
  type: z.enum([
    'heading',
    'publication',
    'timeline',
    'grid',
    'embed',
    'stage',
    'comparison',
    'image',
    'richText',
    'notice'
  ]),
  id: z.string().regex(/^[a-z0-9-]+$/)
});
export const formats = {
  page: z.looseObject({
    position: z.object({
      slug: pair,
      parentId: uuid.optional(),
      explicit: pair.partial().optional(),
      home: z.boolean().optional()
    }),
    sections: z.array(section),
    title: pair
  }),
  menu: z.object({ items: z.array(z.object({ href: internal, label: pair.optional() })) }),
  resource: z.discriminatedUnion('profile', [
    z.looseObject({
      profile: z.enum(['document', 'timeline', 'video', 'external', 'environment', 'model']),
      name: z.string().min(1),
      files: z.record(z.string(), fileRef)
    }),
    z.object({
      // Packages created in 0.4b predate profiles. Keep their precise role diagnostics.
      profile: z.undefined().optional(),
      group: z.string().min(1),
      files: z.strictObject({
        low: fileRef,
        high: fileRef,
        poster: fileRef,
        assembly: fileRef,
        inspection: fileRef
      })
    })
  ]),
  object: z.object({ resourceId: uuid }),
  scene: z.object({
    placements: z.array(
      z.object({ id: z.string(), objectId: uuid, x: z.number(), scale: z.number().positive() })
    )
  }),
  catalog: z.object({
    id: z.string(),
    slugs: pair,
    anchors: z.array(z.string()),
    aliases: z.array(z.string()),
    hero: z
      .object({
        src: z.union([pair, z.string()]),
        poster: z.union([pair, z.string()]),
        hashes: z.array(z.string().length(64)).min(1)
      })
      .optional()
  }),
  media: z.looseObject({ fileId: z.uuid() })
};
export async function syncBlog(c: Client, draft: Draft, version: number) {
  const item = await identity(c, 'post', draft.id, draft, version);
  if (item.version === version) {
    requireValue(isDeepStrictEqual(item.draft, JSON.parse(JSON.stringify(draft))), 'Versionskonflikt');
    return item;
  }
  return change(c, item, draft, version);
}
