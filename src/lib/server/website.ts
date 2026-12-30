import { z } from 'zod';
import { groups, errorFor, effective } from '../website.ts';
import { requireValue } from './records.ts';
import { locales, mediaPattern, type Fields, type Locale } from '../content.ts';
import { delivery, type AssetRow, type Usage } from './posts.ts';
const id = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,100}$/)
  .refine((v) => v.split('.').every((p) => !['prototype', 'constructor', '__proto__'].includes(p)));
const pair = z.strictObject({ de: z.string().max(4000), en: z.string().max(4000) });
const images = z.record(id, z.object({ src: z.union([pair, z.string()]).optional() }));
export const schema = z.strictObject({
  global: z.enum(Object.keys(groups) as [string, ...string[]]),
  rules: z.record(
    id,
    z.strictObject({
      label: z.string(),
      context: z.string(),
      params: z.array(z.enum(['step', 'total', 'title', 'minutes', 'spacemouse', 'count']))
    })
  ),
  values: z.record(id, pair),
  images
});
export function verify(d: Fields, strict = true) {
  const x = schema.parse(d);
  const allowed =
    x.global === 'brand'
      ? ['logoLight', 'logoDark', 'icon', 'apple']
      : x.global === 'seo'
        ? ['share']
        : [];
  requireValue(
    Object.keys(x.images).every((k) => allowed.includes(k)),
    'Unbekannte Bildrolle'
  );
  if (x.global === 'brand')
    for (const k of ['logoLight', 'logoDark']) requireValue(x.images[k]?.src, 'Logo fehlt');
  requireValue(Object.keys(x.values).length === Object.keys(x.rules).length, 'Textumfang prüfen');
  for (const [k, r] of Object.entries(x.rules)) {
    requireValue(Object.hasOwn(x.values, k), 'Fehlender Text ' + k);
    if (strict)
      for (const l of locales) {
        if (k === 'seo.card')
          requireValue(
            ['summary', 'summary_large_image'].includes(x.values[k][l]),
            l + ' · Kartenformat prüfen'
          );
        const error = errorFor(x.values[k][l], r.params);
        requireValue(!error, l.toUpperCase() + ' · ' + r.label + ' · ' + k + ' · ' + error);
      }
  }
  return x;
}
// Apply only explicit inheritance. Legacy controls are local overrides.
export function mediaControls(sections: unknown, settings: Fields | undefined, l: Locale) {
  if (!settings || !sections || typeof sections !== 'object') return;
  const video = (sections as Fields).video;
  if (video?.mode === 'loop' && video.inheritControls === true) {
    video.controls = Object.fromEntries(
      ['play', 'pause', 'error', 'open'].map((k) => [k, settings['media.' + k][l]])
    );
  }
  for (const v of Object.values(sections)) mediaControls(v, settings, l);
}
export function settings(d: Fields, l: Locale, assets: Map<string, AssetRow>, visible: Usage[]) {
  const values = { ...d.values };
  for (const [k, v] of Object.entries(d.images) as [string, Fields][]) {
    if (!v.src && d.global === 'seo') continue;
    requireValue(mediaPattern.test(v.src), l + ' · Bild fehlt · ' + k);
    const img = delivery({ src: v.src }, 'art', '/images/' + k, assets, visible);
    values['images.' + k] = img.src;
  }
  return { global: d.global, values };
}
export function dictionary(rows: Fields[]) {
  const all = rows.filter((x) => x.payload?.global);
  return all.length ? Object.assign({}, ...all.map((x) => x.payload.values)) : undefined;
}
export function decorated(rows: Fields[]) {
  const globals = dictionary(rows);
  if (!globals) return rows;
  return rows.map((x) =>
    x.payload?.slug != null ? { ...x, payload: effective(x.payload, globals) } : x
  );
}
