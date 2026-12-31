import { z } from 'zod';
import { internal } from './routes.ts';
import type { Fields } from './content.ts';
const uuid = z.uuidv7(),
  name = z.string().trim().min(1).max(180),
  id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/);
const label = z.strictObject({ de: name, en: name });
const finite = z.number().min(-100000).max(100000);
export const vec = z.tuple([finite, finite, finite]);
const transform = { position: vec, rotation: vec.optional(), scale: finite.positive().optional() };
const responsive = z.strictObject(transform).partial();
const tile = z.strictObject({
  bakedYaw: finite.optional(),
  size: finite.positive(),
  index: z.int().nonnegative(),
  offset: z.tuple([finite, finite])
});
const settings = z.record(z.string(), z.json());
const camera = z
  .looseObject({
    position: vec,
    target: vec,
    fov: z.number().min(1).max(165),
    minAspect: finite.positive().optional(),
    renderScale: z.number().positive().max(4).optional(),
    orbit: z
      .union([
        z.literal(false),
        z.looseObject({
          yaw: finite.nonnegative(),
          pitch: finite.nonnegative(),
          pan: finite.nonnegative().optional(),
          maxZoom: finite.min(1).optional()
        })
      ])
      .optional()
  })
  .refine(
    (v) => Math.hypot(...v.position.map((x, i) => x - v.target[i])) > 1e-6,
    'Kamera und Zielpunkt trennen'
  );
export const pose = z.strictObject({
  ...transform,
  portrait: responsive.optional(),
  restOnSurface: z.boolean().optional(),
  contacts: z.array(vec).optional(),
  shadowTile: tile.optional(),
  taskLight: settings.optional(),
  transition: settings.optional()
});
const link = internal.nullable();
const presentation = z.strictObject({ de: settings, en: settings });
export const instance = z.strictObject({
  key: id,
  objectId: uuid,
  pose,
  hidden: z.boolean().optional(),
  label: label.optional(),
  target: link.optional(),
  appearance: presentation.optional(),
  detail: z.boolean().optional()
});
export const rule = z.strictObject({
  key: id,
  profile: z.enum(['scene', 'detail', 'photo', 'alpine', 'blog', 'article']),
  trigger: id,
  target: internal,
  shared: z.array(id),
  reverse: z.boolean(),
  fallback: z.literal('link'),
  enabled: z.boolean()
});
const surface = z.looseObject({
  id,
  placementId: id,
  target: z.strictObject({ material: name }),
  region: z.tuple([finite, finite, finite, finite]),
  profile: z.enum(['alpine', 'blog']),
  destination: internal
});
const scene = z.strictObject({
  spatial: z.literal('scene'),
  schema: z.literal(1),
  key: id,
  title: label,
  pageId: uuid,
  sectionKey: name,
  section: id,
  profile: z.enum(['stage', 'career', 'models']),
  settings,
  camera,
  portraitCamera: camera.optional(),
  compactCamera: camera.optional(),
  placements: z.array(instance).max(1000),
  transitions: z.array(rule),
  surfaces: z.array(surface),
  portal: settings.optional()
});
const object = z
  .strictObject({
    spatial: z.literal('object'),
    schema: z.literal(1),
    key: id,
    title: label,
    name: label.optional(),
    target: link.optional(),
    geometry: settings.optional(),
    modelId: uuid.optional(),
    defaults: z.strictObject(transform).partial().optional(),
    standardView: settings.optional()
  })
  .refine(
    (x) => Boolean(x.geometry) !== Boolean(x.modelId),
    'Genau eine Geometrie oder Modellreferenz angeben'
  );
const resource = z.strictObject({
  spatial: z.literal('resource'),
  schema: z.literal(1),
  key: name,
  role: z.enum(['geometry', 'environment', 'poster', 'texture', 'layer', 'gallery']),
  schemaHash: z.string().length(64),
  mediaId: uuid,
  fileId: z.uuid(),
  mime: name,
  materials: z.array(z.string()),
  bytes: z.int().positive(),
  decoders: z.array(name),
  bounds: settings.optional()
});
export const spatial = z.discriminatedUnion('spatial', [scene, object, resource]);
export type Spatial = z.infer<typeof spatial>;
export type Scene = z.infer<typeof scene>;
export type Placement = z.infer<typeof instance>;
export type ObjectSpec = z.infer<typeof object>;
export type Rule = z.infer<typeof rule>;
export type SpatialDoc = {
  id: string;
  version: number;
  draft: Fields;
  live?: number;
  source_key: string;
  kind: string;
};
export function overlap(d: Fields) {
  const notes: string[] = [];
  for (const format of ['position', 'portrait']) {
    const occupied = new Map<string, string>();
    for (const p of d.placements ?? []) {
      if (p.hidden) continue;
      const position =
        format === 'portrait' ? (p.pose.portrait?.position ?? p.pose.position) : p.pose.position;
      const key = position.map((x: number) => x.toFixed(5)).join(',');
      if (occupied.has(key))
        notes.push(
          (format === 'position' ? 'Desktop' : 'Hochformat') +
            ' · ' +
            p.key +
            ' und ' +
            occupied.get(key) +
            ' am selben Ort'
        );
      occupied.set(key, p.key);
    }
  }
  return notes;
}
export function spatialIssue(d: Fields) {
  const r = spatial.safeParse(d);
  if (!r.success)
    return r.error.issues
      .slice(0, 6)
      .map((i) => i.path.join('/') + ' · ' + i.message)
      .join(' · ');
  if (d.spatial !== 'scene') return '';
  function duplicates(a: string[]) {
    return new Set(a).size !== a.length;
  }
  if (
    duplicates(d.placements.map((x: Fields) => x.key)) ||
    duplicates(d.surfaces.map((x: Fields) => x.id)) ||
    duplicates(d.transitions.map((x: Fields) => x.key))
  )
    return 'Doppelte Kennung';
  const rules = d.transitions.filter((x: Fields) => x.enabled);
  if (
    d.transitions.some(
      (r: Rule) =>
        r.profile === 'scene' &&
        (r.trigger !== 'navigation' ||
          r.target.anchor ||
          r.target.query?.length ||
          r.target.targetId === d.pageId ||
          duplicates(r.shared))
    )
  )
    return 'Szenenfahrt und Ziel prüfen';
  if (
    d.surfaces.some(
      (w: Fields) => !d.placements.some((p: Fields) => !p.hidden && p.key === w.placementId)
    )
  )
    return 'Sichtbare Platzierung für Materialfläche fehlt';
  if (duplicates(rules.map((x: Rule) => x.trigger + '|' + x.target.targetId + '|' + x.profile)))
    return 'Widersprüchliche Übergänge';
  if (!d.placements.some((p: Fields) => !p.hidden))
    return 'Mindestens eine sichtbare Platzierung wählen';
  if (!d.settings.environment) return 'Umgebung fehlt';
  return '';
}
