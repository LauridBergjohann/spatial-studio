// Laboratory vocabulary only. No imports from the application or its database.
import { z } from 'zod';
export const locales = ['de', 'en'] as const;
export type Locale = (typeof locales)[number];
const key = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const path = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/);
const both = <T extends z.ZodType>(value: T) => z.strictObject({ de: value, en: value });
const text = both(z.string().trim().min(1));
const file = z.strictObject({ media: key, file: key });
const image = z.strictObject({ light: file, dark: file.optional(), alt: text });
const link = z.strictObject({ target: key, anchor: key.optional() });
const block = z.discriminatedUnion('type', [
  z.strictObject({ id: key, type: z.literal('heading'), title: text }),
  z.strictObject({ id: key, type: z.literal('comparison'), a: file, b: file }),
  z.strictObject({ id: key, type: z.literal('publication'), preview: both(file) }),
  z.strictObject({
    id: key,
    type: z.literal('timeline'),
    events: z.array(z.strictObject({ target: key, anchor: key })).min(1)
  }),
  z.strictObject({ id: key, type: z.literal('embed'), target: key }),
  z.strictObject({ id: key, type: z.literal('stage'), scene: key }),
  // New in format 2, deliberately absent from the older delivery client.
  z.strictObject({ id: key, type: z.literal('notice'), title: text, required: z.boolean() })
]);
const common = { id: key, rev: z.int().positive(), format: z.literal(2) };
const page = {
  ...common,
  paths: both(path),
  title: text,
  parent: key.optional(),
  links: z.array(link).default([]),
  cover: image.optional(),
  sections: z.array(block)
};
export const schema = z.discriminatedUnion('kind', [
  z.strictObject({ ...page, kind: z.literal('page') }),
  z.strictObject({ ...page, kind: z.literal('post'), cover: image }),
  z.strictObject({ ...common, kind: z.literal('menu'), items: z.array(link) }),
  z.strictObject({
    ...common,
    kind: z.literal('redirects'),
    rules: z.array(
      z.strictObject({
        from: both(path),
        to: both(path)
      })
    )
  }),
  z.strictObject({
    ...common,
    kind: z.literal('resource'),
    files: z.strictObject({
      low: file,
      high: file,
      poster: file,
      assembly: file,
      inspection: file
    })
  }),
  z.strictObject({ ...common, kind: z.literal('object'), resource: key }),
  z.strictObject({
    ...common,
    kind: z.literal('scene'),
    placements: z.array(
      z.strictObject({
        id: key,
        object: key,
        x: z.number(),
        scale: z.number().positive()
      })
    )
  })
]);
export type Doc = z.infer<typeof schema>;
export type Input = z.input<typeof schema>;
export type FileRef = z.infer<typeof file>;
export type Page = Extract<Doc, { kind: 'page' | 'post' }>;
export type Block = Page['sections'][number];
export type Role = keyof Extract<Doc, { kind: 'resource' }>['files'];
export const isPage = (doc: Doc): doc is Page => doc.kind === 'post' || doc.kind === 'page';

const legacy = z.strictObject({
  id: key,
  rev: common.rev,
  format: z.literal(1),
  kind: z.literal('page'),
  title: text,
  slugs: both(path),
  sections: z.array(z.strictObject({ id: key, type: z.literal('heading'), title: text }))
});
export function read(raw: unknown): Doc {
  const { format } = z.looseObject({ format: z.number() }).parse(raw);
  if (format === 1) {
    const { slugs, ...v1 } = legacy.parse(raw);
    return schema.parse({ ...v1, format: 2, paths: slugs });
  }
  if (format !== 2) throw Error('Unsupported format ' + format);
  return schema.parse(raw);
}

// Unknown types are never interpreted as markup or executable components.
export function olderClient(raw: unknown) {
  const envelope = z.looseObject({ type: key, required: z.boolean().default(true) }).parse(raw);
  if (envelope.type === 'heading')
    return z.strictObject({ type: z.literal('heading'), id: key, title: z.string() }).parse(raw);
  if (envelope.required) throw Error('Incompatible section ' + envelope.type);
  return null;
}
