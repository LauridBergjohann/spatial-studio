import { z } from 'zod';
import { mediaPattern, trans, type Fields } from './content.ts';
export const labels = {
  model: 'Modelle',
  designer: 'Designer',
  series: 'Serien',
  reference: 'Referenzen',
  collection: 'Sammlungen',
  kit: 'Bausätze',
  credits: 'Quellen'
};
export type Family = keyof typeof labels;
const uuid = z.uuidv7(),
  text = z.string().trim().min(1),
  pair = z.strictObject({ de: text, en: text });
const base = { domainSpec: z.literal(1), title: pair };
const photo = z.string().regex(mediaPattern);
const image = z.strictObject({
  src: photo,
  alt: pair,
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  small: photo.optional()
});
const key = z.uuid(),
  link = z.strictObject({ _key: key, id: uuid });
const rows = <T extends z.ZodType<{ _key: string }>>(entry: T) =>
  z
    .array(entry)
    .max(500)
    .refine((a) => new Set(a.map((x) => x._key)).size === a.length, 'Zeilenschlüssel doppelt');
const manual = rows(link).refine(
  (a) => new Set(a.map((x) => x.id)).size === a.length,
  'Doppelte Auswahl'
);
const file = z.strictObject({ fileId: z.uuid(), mediaId: uuid });
const optionalPair = z.strictObject({ de: z.string(), en: z.string() });
const story = z.strictObject({
  headline: pair,
  paragraphs: rows(z.strictObject({ _key: key, text: pair })),
  panorama: image.optional(),
  articles: rows(z.strictObject({ _key: key, id: text, headline: pair, text: pair, image })),
  included: z.strictObject({
    image,
    items: rows(
      z.strictObject({
        _key: key,
        id: text,
        title: pair,
        quantity: z.number().int().positive().optional(),
        description: optionalPair.optional()
      })
    )
  })
});
export const querySchema = z
  .strictObject({
    name: z.enum(['overview', 'series', 'similar']),
    seriesId: uuid.optional(),
    limit: z.number().int().min(1).max(1000),
    order: z.enum(['rank', 'title', 'age']),
    exclude: manual.optional()
  })
  .refine((q) => q.name !== 'series' || q.seriesId, 'Serie fehlt');
export type Query = z.infer<typeof querySchema>;
export const domainSchema = z
  .discriminatedUnion('domain', [
    z.strictObject({ ...base, domain: z.literal('designer') }),
    z.strictObject({ ...base, domain: z.literal('series') }),
    z.strictObject({
      ...base,
      domain: z.literal('credits'),
      names: rows(z.strictObject({ _key: key, name: text })).min(1)
    }),
    z.strictObject({
      ...base,
      domain: z.literal('reference'),
      code: text,
      src: photo,
      alt: pair,
      url: z.url({ protocol: /^https?$/ }).refine((u) => !new URL(u).username && !new URL(u).password)
    }),
    z.strictObject({
      ...base,
      domain: z.literal('collection'),
      introduction: pair,
      cardSize: z.enum(['m', 's']),
      refs: manual
    }),
    z.strictObject({
      ...base,
      domain: z.literal('kit'),
      source: text,
      base: z.record(z.string(), z.unknown()),
      assemblyView: z.record(z.string(), z.unknown()),
      scene: z.record(z.string(), z.unknown()),
      creditsId: uuid,
      docKey: text,
      documentTitle: text,
      pageCount: z.number().int().positive(),
      pages: rows(
        z.strictObject({
          _key: key,
          number: z.number().int().positive(),
          width: z.number().int().positive(),
          height: z.number().int().positive(),
          src: photo
        })
      )
        .min(1)
        .max(24),
      files: z.strictObject({
        low: file,
        high: file,
        scene: file,
        targets: file,
        inspection: file,
        runtime: file,
        pdf: file,
        csv: file,
        xml: file
      }),
      parts: z.number().int().positive(),
      steps: z.number().int().positive(),
      positions: z.number().int().positive()
    }),
    z.looseObject({
      ...base,
      domain: z.literal('model'),
      template: z.literal('model'),
      pageSpec: z.literal(1),
      description: pair,
      rank: z.number().int().nonnegative(),
      age: z.number().int().positive().max(120),
      kitId: uuid,
      designerId: uuid,
      seriesId: uuid.optional(),
      poster: photo,
      story: z.record(z.string(), z.unknown()),
      downloads: z.strictObject({ pdf: z.boolean(), csv: z.boolean(), xml: z.boolean() }),
      media: rows(
        z.strictObject({
          _key: key,
          id: text,
          kind: z.literal('image'),
          src: photo,
          thumbnail: photo.optional(),
          small: photo.optional(),
          fit: z.enum(['contain', 'cover']),
          label: pair,
          alt: pair
        })
      ),
      related: manual,
      query: querySchema.optional(),
      collections: rows(
        z.strictObject({
          _key: key,
          id: uuid,
          refs: manual.optional(),
          title: pair.optional(),
          introduction: pair.optional()
        })
      ),
      annotations: rows(z.strictObject({ _key: key, id: text, label: optionalPair })).optional()
    })
  ])
  .superRefine((entry, ctx) => {
    if (entry.domain !== 'model') return;
    const order = (entry as Fields).detailOrder as string[] | undefined;
    const result = story.safeParse((entry as Fields).story);
    if (!result.success)
      for (const issue of result.error.issues) {
        if (!order || order.includes(issue.path[0] === 'included' ? 'included' : 'description'))
          ctx.addIssue({ code: 'custom', path: ['story', ...issue.path], message: issue.message });
      }
  });
export type Domain = z.infer<typeof domainSchema>;
export const row = (id: string) => ({ _key: crypto.randomUUID(), id });
export function keys<T extends Fields>(a: T[]) {
  return a.map((x) => ({ ...x, _key: crypto.randomUUID() }));
}
export function newModel(parentId: string): Fields {
  return {
    domainSpec: 1,
    domain: 'model',
    pageSpec: 1,
    template: 'model',
    sections: [],
    position: { parentId, slug: trans() },
    slugMode: trans('auto', 'auto'),
    title: trans(),
    description: trans(),
    searchable: true,
    indexable: true,
    sitemap: true,
    rank: Date.now(),
    age: 6,
    poster: '',
    media: [],
    related: [],
    collections: [],
    downloads: { pdf: false, csv: false, xml: false },
    story: {
      headline: trans(),
      paragraphs: [],
      articles: [],
      included: { image: { src: '', alt: trans() }, items: [] }
    }
  };
}
