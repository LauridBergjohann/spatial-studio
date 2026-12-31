import type { SectionData } from '@page-sections/core';
import { validateSections } from '@page-sections/core/validation';
import { catalogue, output } from './catalogue.ts';
import { z } from 'zod';

export const locales = ['de', 'en'] as const;
export type Locale = (typeof locales)[number];
export const trans = (de = '', en = '') => ({ de, en });
export type Text = ReturnType<typeof trans>;
export type Asset = {
  defaults?: Text;
  id: string;
  name: string;
  width: number;
  height: number;
  mime: string;
};
// JSON may carry extensions unknown to the structured controls.
export type Fields = Record<string, any>;
export type Section = Fields & { id: string; type: string; title?: Text | string };
const text = z.looseObject({ de: z.string(), en: z.string() });
const id = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(120);
const base = z.looseObject({
  id,
  publishedAt: z.string(),
  updatedAt: z.iso.datetime({ offset: true }).optional(),
  teaserFrom: id.optional(),
  coverVideo: z
    .strictObject({
      provider: z.literal('html5'),
      src: z.union([
        z.string().max(2048),
        z.strictObject({ de: z.string().max(2048), en: z.string().max(2048) })
      ]),
      label: z.strictObject({ de: z.string().max(300), en: z.string().max(300) })
    })
    .optional(),
  slugs: text,
  slugMode: z.object({ de: z.enum(['auto', 'manual']), en: z.enum(['auto', 'manual']) }).optional(),
  title: text,
  description: text,
  tags: z.array(z.string()),
  projectIds: z.array(z.string()).default([]),
  image: z.looseObject({
    src: z.union([z.string(), text]),
    srcDark: z.union([z.string(), text]).optional(),
    alt: text
  }),
  sections: z.array(z.looseObject({ id, type: z.string() })).max(250)
});
export type Draft = {
  id: string;
  publishedAt: string;
  updatedAt?: string;
  teaserFrom?: string;
  coverVideo?: { provider: 'html5'; src: string | Text; label: Text };
  slugs: Text;
  slugMode?: Record<Locale, 'auto' | 'manual'>;
  title: Text;
  description: Text;
  tags: string[];
  projectIds: string[];
  image: Fields;
  sections: Section[];
};
export class ContentError extends Error {}
export function parseDraft(input: unknown): Draft {
  const result = base.safeParse(input);
  if (!result.success)
    throw new ContentError('Ungültiger Entwurf · ' + result.error.issues[0].path.join('.'));
  const d = result.data;
  if (d.teaserFrom && d.coverVideo) throw new ContentError('Nur eine Quelle für das Titelvideo wählen.');
  if (
    !d.id.startsWith('blog-') ||
    new Set([d.id, ...d.sections.map((s) => s.id)]).size !== d.sections.length + 1
  )
    throw new ContentError('Beitrags- und Section-IDs müssen eindeutig sein.');
  return { ...d, status: 'draft' } as Draft;
}
export function blank(): Draft {
  return parseDraft({
    id: 'blog-' + crypto.randomUUID(),
    title: trans(),
    description: trans(),
    slugs: trans('blog/', 'blog/'),
    slugMode: { de: 'auto', en: 'auto' },
    publishedAt: new Date().toISOString().slice(0, 19) + 'Z',
    tags: [],
    projectIds: [],
    image: { src: '', alt: trans() },
    sections: []
  });
}
export function localize(value: any, lang: Locale): any {
  if (Array.isArray(value)) return value.map((v) => localize(v, lang));
  if (!value || typeof value !== 'object') return value;
  if (Object.hasOwn(value, 'de') || Object.hasOwn(value, 'en')) return localize(value[lang], lang);
  const copy = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, localize(v, lang)]));
  if (copy.srcDark === '') delete copy.srcDark;
  return copy;
}
export function status(version: number, released: number | null) {
  return !released
    ? 'Entwurf'
    : released === version
      ? 'Veröffentlicht'
      : 'Unveröffentlichte Änderungen';
}
export const privateUrl = (id: string) => '/private/' + id;
export const mediaPattern = /^\/private\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
export const editors = Object.fromEntries(Object.entries(catalogue).map(([k, v]) => [k, v.label.de]));
const supported = new Set(Object.keys(editors));
const issueMessages: Record<string, string> = {
  'unknown-section-type': 'Kein Renderer vorhanden',
  'empty-text': 'Text fehlt',
  required: 'Pflichtfeld fehlt',
  'invalid-value': 'Wert nicht erlaubt',
  'expected-string': 'Text erwartet',
  'expected-array': 'Liste erwartet',
  'expected-object': 'Objekt erwartet',
  'missing-image-description': 'Alt-Text fehlt',
  'invalid-link': 'Link oder Bild fehlt',
  'duplicate-section-id': 'Doppelte ID',
  'invalid-section-id': 'Ungültige ID'
};
function checkTree(value: any, path: string, strict: boolean, page = false) {
  if (!value || typeof value !== 'object') return;
  for (const [key, item] of Object.entries(value)) {
    const field = path + '.' + key;
    if (
      ['src', 'srcDark', 'poster'].includes(key) &&
      (typeof item !== 'string' ||
        (!mediaPattern.test(item) &&
          !(key === 'src' && /\.video$/.test(path) && /^https:\/\//.test(item))))
    )
      throw new ContentError(field + ' · Studiomedium auswählen');
    if (['__proto__', 'prototype', 'constructor', 'srcset'].includes(key))
      throw new ContentError(field + ' · In Studio nicht unterstützt');
    if (
      key === 'href' &&
      (typeof item !== 'string' ||
        !/^(https?:\/\/|mailto:|tel:|#|\/(?!\/))/i.test(item) ||
        /[\\\s\u0000-\u001f]/.test(item))
    )
      throw new ContentError(field + ' · Unzulässiger Link');
    if (key === 'categories' && Array.isArray(item))
      for (const cat of item)
        if (!/^#[a-f0-9]{6}$/i.test(cat?.color)) throw new ContentError(field + ' · Farbe prüfen');
    if (key === 'initialItemKey' && !value.list?.some((x: Fields) => (x.itemKey ?? x.id) === item))
      throw new ContentError(field + ' · Anfangskarte fehlt');
    if (Array.isArray(item) && ['events', 'categories', 'list', 'items', 'blocks'].includes(key)) {
      const ids = item.flatMap((x) => (x?.id ? [x.id] : [])),
        keys = item.flatMap((x) => (x?.itemKey ? [x.itemKey] : []));
      if (new Set(ids).size !== ids.length || new Set(keys).size !== keys.length)
        throw new ContentError(field + ' · Doppelte Kennung');
    }
    if (key === 'style') {
      const v = item as Fields;
      if (
        !v ||
        typeof v !== 'object' ||
        (v.width !== undefined && !/^(?:\d{1,4}(?:\.\d{1,2})?)(?:%|px|rem|em|vw|ch)$/.test(v.width)) ||
        (v.color !== undefined && !/^#[a-f0-9]{6}$/i.test(v.color))
      )
        throw new ContentError(field + ' · Breite oder Farbe prüfen');
    }
    if (
      key === 'objectPosition' &&
      (typeof item !== 'string' ||
        !/^(left|right|center|top|bottom|[0-9.]+%)( (left|right|center|top|bottom|[0-9.]+%))?$/.test(
          item
        ))
    )
      throw new ContentError(field + ' · Bildposition prüfen');
    if (key === 'position' && (typeof item !== 'number' || item < 0 || item > 100))
      throw new ContentError(field + ' · 0 bis 100 erwartet');
    if (!page && key === 'headingLevel' && item === 1)
      throw new ContentError(field + ' · Überschriften ab Ebene 2 wählen');
    if (
      strict &&
      [
        'alt',
        'label',
        'title',
        'headline',
        'text',
        'body',
        'description',
        'unavailable',
        'code'
      ].includes(key) &&
      (item == null ||
        (typeof item === 'string' && !item.trim()) ||
        (Array.isArray(item) && !item.length))
    )
      throw new ContentError(field + ' · Text fehlt');
    if (strict && key === 'blocks' && Array.isArray(item) && !item.length)
      throw new ContentError(field + ' · Absatz fehlt');
    checkTree(item, field, strict, page);
  }
}
// Resolve on a copy. Editorial overrides, including an explicit decorative choice, win.
export function withDefaults<T>(value: T, lang: Locale, alt: (id: string) => string | undefined): T {
  const copy = JSON.parse(JSON.stringify(value));
  function walk(o: any) {
    if (!o || typeof o !== 'object') return;
    const src = typeof o.src === 'string' ? o.src : o.src?.[lang];
    const id = typeof src === 'string' && mediaPattern.exec(src)?.[1];
    if (id && !(typeof o.alt === 'string' ? o.alt : o.alt?.[lang])?.trim()) {
      const fallback = alt(id);
      if (fallback) {
        if (typeof o.alt === 'object' && o.alt) o.alt[lang] = fallback;
        else o.alt = fallback;
      }
    }
    for (const child of Object.values(o)) walk(child);
  }
  walk(copy);
  return copy;
}
export function resolveSections(
  sections: Section[],
  lang: Locale,
  strict = true,
  page = false
): SectionData[] {
  const rows = localize(sections, lang) as SectionData[];
  // Page Sections validates a safe display URL. The draft keeps the full reference.
  const decoration: Fields[] = [];
  function display(v: any) {
    if (!v || typeof v !== 'object') return;
    if (v.kind === 'document' && v.document?.downloadFile && v.document.download) {
      if (!mediaPattern.test(v.document.downloadFile)) throw new ContentError('PDF-Download prüfen');
      v.document.href = v.document.downloadFile;
    }
    if (v.decorative === true && v.src) {
      decoration.push(v);
      v.alt = 'Dekoration';
    }
    if (v.href && typeof v.href === 'object') {
      const link = v.href;
      if (link.type === 'internal' && z.uuidv7().safeParse(link.targetId).success)
        v.href = '#' + (link.anchor ?? link.targetId);
      else if (link.pageId || link.target) v.href = '#' + (link.sectionId ?? link.anchor ?? 'target');
    }
    for (const child of Object.values(v)) display(child);
  }
  display(rows);
  const problem = validateSections(rows)[0];
  if (problem)
    throw new ContentError(
      lang.toUpperCase() +
        ' · sections.' +
        problem.path.join('.') +
        ' · ' +
        (issueMessages[problem.code] ?? problem.code)
    );
  rows.forEach((s, i) => {
    const path = lang.toUpperCase() + ' · sections.' + i;
    if (!supported.has(s.type))
      throw new ContentError(path + '.type · Kein Studio-Renderer für ' + s.type);
    if (!id.safeParse(s.id).success) throw new ContentError(path + '.id · Ungültige ID');
    checkTree(output(s, 'section', path), path, strict, page);
    if (strict && s.type === 'heading' && !(s.headline ?? (page ? s.title : ''))?.trim())
      throw new ContentError(path + '.headline · Überschrift fehlt');
  });
  for (const image of decoration) image.alt = '';
  return output(rows, 'section[]');
}
export function resolvePost(d: Draft, lang: Locale) {
  const { title, description, image, publishedAt, tags, projectIds } = localize(d, lang);
  const slug = d.slugs[lang];
  function require(ok: unknown, field: string) {
    if (!ok) throw new ContentError(lang.toUpperCase() + ' · ' + field);
  }
  require(title.trim(), 'Titel fehlt');
  require(description.trim(), 'Beschreibung fehlt');
  require(/^blog\/[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) &&
    slug !== 'blog/feed' &&
    slug.length <= 180, 'Slug muss die Form blog/mein-beitrag haben');
  require(z.iso.datetime({ offset: true }).safeParse(publishedAt).success &&
    Number.isFinite(Date.parse(publishedAt)), 'Beitragsdatum mit Zeitzone fehlt oder ist ungültig');
  for (const [field, items] of [
    ['Tags', d.tags],
    ['Projekt-IDs', d.projectIds]
  ] as const)
    require(new Set(items).size === items.length && items.every((v) => id.safeParse(v).success), field +
      ' · Eindeutige IDs verwenden');
  require(!d.updatedAt ||
    Date.parse(d.updatedAt) >
      Date.parse(publishedAt), 'Änderungsdatum muss nach dem Beitragsdatum liegen');
  if (image.decorative === true) image.alt = 'Dekoration';
  require(image.alt.trim(), 'Alt-Text des Titelbilds fehlt');
  checkTree(output(image, 'art'), lang.toUpperCase() + ' · Titelbild', true);
  if (image.decorative === true) image.alt = '';
  require(d.sections.length, 'Mindestens eine Section erforderlich');
  return {
    id: d.id,
    locale: lang,
    slug,
    title,
    description,
    publishedAt,
    ...(d.teaserFrom ? { teaserFrom: d.teaserFrom } : {}),
    tags,
    projectIds,
    image,
    sections: resolveSections(d.sections, lang)
  };
}
