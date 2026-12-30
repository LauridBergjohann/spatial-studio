import { z } from 'zod';
import { ContentError, locales, type Locale, type Text } from './content.ts';

export const segment = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function slugFor(title: string) {
  const map: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };
  return title
    .normalize('NFC')
    .toLowerCase()
    .replace(/[äöüß]/g, (x) => map[x])
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
export function problem(slug: string) {
  if (!segment.test(slug))
    return 'Ein Segment aus Kleinbuchstaben, Zahlen und einfachen Bindestrichen eingeben.';
  if (slug.length > 175) return 'Maximal 175 Zeichen.';
  if (['feed', 'rss', 'sitemap', 'api', 'go', 'media', 'search', 'suche', 'de', 'en'].includes(slug))
    return 'Reservierter Slug.';
  return '';
}
export function validatePath(path: string, home = false) {
  if (home && path === '') return path;
  const parts = path.split('/');
  if (
    path.length > 180 ||
    parts.some((s) => !segment.test(s)) ||
    /^(?:api|admin|media|private|go|de|en|suche|search|rss|feed|sitemap|static|assets|login|editor|blog\/feed)(?:\/|$)/.test(
      path
    )
  )
    throw new ContentError('Ungültiger oder reservierter Pfad /' + path);
  return path;
}
export function href(lang: Locale, path: string, query: [string, string][] = [], anchor?: string) {
  const tail = new URLSearchParams(query).toString();
  return (
    '/' +
    lang +
    (path ? '/' + path : '') +
    (tail ? '?' + tail : '') +
    (anchor ? '#' + encodeURIComponent(anchor) : '')
  );
}
export const internal = z.strictObject({
  type: z.literal('internal'),
  targetId: z.uuidv7(),
  anchor: z.string().regex(segment).optional(),
  query: z.array(z.tuple([z.string(), z.string()])).optional()
});
export type Link = z.infer<typeof internal>;
export type Paths = Map<string, Text>;
export type Address = { namespace: string; path: string; document_id: string; source?: string };
export type Lookup = {
  keys: Map<string, string>;
  claims: Map<string, string>;
  paths: Paths;
  ambiguous?: Map<string, { id: string; key: string }[]>;
};
export function claim(index: Map<string, string>, c: Address) {
  const k = c.namespace + ':' + c.path;
  if (index.has(k) && index.get(k) !== c.document_id)
    throw new ContentError('Slug bereits vergeben · ' + k + ' · ' + (c.source ?? 'Historie'));
  index.set(k, c.document_id);
}
export class AmbiguousLink extends ContentError {
  choices: { id: string; key: string }[];
  url: URL;
  constructor(choices: { id: string; key: string }[], url: URL) {
    super(
      'Mehrdeutige Adresse ' +
        url.pathname +
        ' · Ziel-ID angeben: ' +
        choices.map((x) => x.key + ' (' + x.id + ')').join(' oder ')
    );
    this.choices = choices;
    this.url = url;
  }
}
export function parseLink(raw: unknown, lookup: Lookup, lang: Locale, own: string): Link | string {
  const key = (x: string) => lookup.keys.get(x) ?? x;
  if (typeof raw !== 'string') {
    const old = z
      .looseObject({
        pageId: z.string().optional(),
        target: z.string().optional(),
        sectionId: z.string().optional(),
        anchor: z.string().optional(),
        query: z.unknown().optional()
      })
      .parse(raw);
    if (!old.pageId && !old.target) return internal.parse(raw);
    const q = old.query;
    const query =
      typeof q === 'string'
        ? [...new URLSearchParams(q)]
        : q && typeof q === 'object' && !Array.isArray(q)
          ? Object.entries(q).flatMap(([k, v]) => [v].flat().map((i) => [k, String(i)]))
          : q;
    return internal.parse({
      type: 'internal',
      targetId: key(old.pageId ?? old.target!),
      anchor: old.sectionId ?? old.anchor,
      query
    });
  }
  if (/[\s\\\x00-\x1f]/.test(raw) || raw.startsWith('//')) throw Error('Ungültige Adresse');
  if (/^(mailto|tel):.+/i.test(raw)) return raw;
  if (!/^(https?:\/\/|\/|#)/i.test(raw)) throw Error('Ungültiger Link');
  const url = new URL(raw, 'https://bergjohann.com');
  if (url.username || url.password)
    throw new ContentError('Anmeldedaten in Adressen sind nicht erlaubt.');
  if (
    !['bergjohann.com', 'www.bergjohann.com'].includes(url.hostname) &&
    url.origin !== process.env.WEBSITE_ORIGIN
  )
    return raw;
  const inputPath = raw.split(/[?#]/)[0];
  if (/%|(?:^|\/)\.{1,2}(?:$|\/)/.test(inputPath)) throw Error('Mehrdeutige URL');
  const path = url.pathname.slice(1).replace(/\/$/, '');
  const [, ns, p] = /^(de|en|go)(?:\/(.*))?$/.exec(path) ?? [];
  const candidates = lookup.ambiguous?.get((ns ?? 'neutral') + ':' + (ns ? (p ?? '') : path));
  if (!raw.startsWith('#') && candidates?.length) throw new AmbiguousLink(candidates, url);
  const targetId = raw.startsWith('#')
    ? own
    : ns
      ? lookup.claims.get(ns + ':' + (p ?? ''))
      : lookup.claims.get('neutral:' + path);
  if (!targetId) throw new ContentError('Unbekanntes internes Ziel ' + url.pathname);
  return internal.parse({
    type: 'internal',
    targetId,
    ...(url.hash ? { anchor: decodeURIComponent(url.hash.slice(1)) } : {}),
    ...(url.search ? { query: [...url.searchParams] } : {})
  });
}
export function blogPaths(
  d: { slugs: Text; title: Text; slugMode?: Record<Locale, 'auto' | 'manual'> },
  published: boolean,
  old?: Text
) {
  for (const l of locales) {
    if (d.slugMode?.[l] === 'auto') {
      if (published && old) {
        d.slugs[l] = old[l];
        d.slugMode[l] = 'manual';
      } else if (!published) d.slugs[l] = 'blog/' + slugFor(d.title[l]);
    }
  }
  return d.slugs;
}

export type Position = { parentId?: string; slug: Text; explicit?: Partial<Text>; home?: boolean };
// Persist explicit paths at move time, including when a parent slug changes.
export function move(
  position: Position,
  parentId: string | undefined,
  previous?: Text,
  recalculate = false
): Position {
  return { ...position, parentId, explicit: recalculate ? {} : (previous ?? position.explicit) };
}
export function tree(nodes: Map<string, Position>, paths: Paths, blog?: string) {
  const pending = new Set<string>(),
    crumbs = new Map<string, string[]>(),
    roots = [...nodes.values()].filter((p) => p.home);
  if (roots.length > 1) throw Error('Mehrere Startseiten');
  function visit(id: string): Text {
    if (pending.has(id)) throw Error('Zyklus im Seitenbaum');
    if (paths.has(id)) return paths.get(id)!;
    const n = nodes.get(id);
    if (!n) throw Error('Fehlende Hauptposition ' + id);
    pending.add(id);
    const parent = n.parentId ? visit(n.parentId) : undefined;
    if (n.home && parent) throw Error('Startseite mit Elternseite');
    const out = { de: '', en: '' };
    for (const l of locales) {
      if (n.home ? n.slug[l] !== '' || n.explicit?.[l] : problem(n.slug[l]))
        throw Error('Slug ' + id + ' ' + l);
      out[l] = validatePath(
        n.explicit?.[l] ?? [parent?.[l], n.slug[l]].filter(Boolean).join('/'),
        n.home
      );
      if (/^blog(?:\/|$)/.test(out[l]) && !(id === blog && out[l] === 'blog'))
        throw Error('Blogroute reserviert');
    }
    pending.delete(id);
    paths.set(id, out);
    crumbs.set(id, n.parentId ? [...(crumbs.get(n.parentId) ?? []), n.parentId] : []);
    return out;
  }
  for (const id of nodes.keys()) visit(id);
  return crumbs;
}
