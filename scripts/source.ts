import { createHash } from 'node:crypto';
import { readFile, readdir, realpath } from 'node:fs/promises';
import { basename, join, relative, isAbsolute } from 'node:path';
import {
  parseDraft,
  resolvePost,
  locales,
  privateUrl,
  mediaPattern,
  type Draft,
  type Fields,
  ContentError
} from '../src/lib/content.ts';
import { bytes, prepareImage, type Prepared, type Stored } from '../src/lib/server/media.ts';

export type Candidate = {
  draft: Draft;
  visible: boolean;
  files: Prepared[];
  references: number;
  digest: string;
};
type Page = { id: string; slugs: Record<'de' | 'en', string>; sections: Fields[] };

export function requireValid(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ContentError(message);
}
function canonical(value: unknown, ids: Map<string, string>): unknown {
  if (typeof value === 'string') {
    const id = mediaPattern.exec(value)?.[1];
    return id ? 'asset:' + (ids.get(id) ?? id) : value;
  }
  if (Array.isArray(value)) return value.map((v) => canonical(v, ids));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, canonical(v, ids)])
    );
  return value;
}
function differences(a: unknown, b: unknown, path = ''): string[] {
  if (a === b) return [];
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return [path];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) =>
    differences((a as Fields)[k], (b as Fields)[k], path ? path + '.' + k : k)
  );
}

export async function source(root: string, cutoff: number, stored: Stored[]) {
  const data = join(root, 'src/lib/server/data');
  const dir = join(data, 'blog');
  const json = async (path: string) => JSON.parse(await readFile(path, 'utf8'));
  const files = (await readdir(dir)).filter((n) => /^blog-.*\.json$/.test(n)).sort();
  requireValid(files.length, 'Keine Blogdateien gefunden');
  const tags = await json(join(dir, 'tags.json'));
  const pages: Page[] = await Promise.all(
    (await json(join(data, 'pages/index.json'))).map((id: string) =>
      json(join(data, 'pages', id + '.page.json'))
    )
  );
  const reserved = new Set([
    'blog/feed',
    'blog/feed.xml',
    ...pages.flatMap((p) => Object.values(p.slugs))
  ]);
  const mediaRoot = await realpath(join(root, 'static'));
  const bySource = new Map<string, Prepared>();
  const byDigest = new Map<string, Prepared>();
  const ids = new Map(stored.map((a) => [a.id, a.digest]));
  async function image(path: string) {
    const cached = bySource.get(path);
    if (cached) return cached;
    requireValid(
      typeof path === 'string' &&
        /^\/(?!\/)/.test(path) &&
        !path.includes('..') &&
        !/[\\:?#]/.test(path),
      'Kein lokaler Bildpfad'
    );
    const file = await realpath(join(mediaRoot, path)).catch(() => null);
    requireValid(
      file && !relative(mediaRoot, file).startsWith('..') && !isAbsolute(relative(mediaRoot, file)),
      'Bilddatei fehlt oder liegt außerhalb von static'
    );
    const result = await prepareImage(await readFile(file), basename(file));
    const existing = stored.find((a) => a.digest === result.digest);
    if (existing) {
      await bytes(existing).catch(() => {
        throw new ContentError('Gespeichertes Bild fehlt oder ist beschädigt');
      });
      result.asset.id = existing.id;
    }
    const item = byDigest.get(result.digest) ?? result;
    ids.set(item.asset.id, item.digest);
    byDigest.set(item.digest, item);
    bySource.set(path, item);
    return item;
  }
  async function load(name: string): Promise<Candidate> {
    const raw = await json(join(dir, name));
    const draft = parseDraft(raw);
    requireValid(
      draft.id + '.json' === name && !pages.some((p) => p.id === draft.id),
      'Dateiname oder ID nicht eindeutig'
    );
    requireValid(['draft', 'published'].includes(raw.status), 'Unbekannter Status');
    requireValid(!Object.values(draft.slugs).some((slug) => reserved.has(slug)), 'Reservierter Pfad');
    requireValid(
      !draft.sections.some((s) => ['blog-heading', 'blog-links', 'blog-cards'].includes(s.id)),
      'Reservierte Section-ID'
    );
    for (const tag of draft.tags)
      requireValid(
        Object.hasOwn(tags, tag) && locales.every((l) => tags[tag][l]?.trim()),
        'Unbekannter Tag oder Übersetzung fehlt'
      );
    for (const id of draft.projectIds)
      requireValid(
        pages.some((p) => p.id === id && p.slugs.en.startsWith('software/')),
        'Unbekanntes Projekt'
      );
    if (draft.teaserFrom)
      requireValid(
        pages
          .find((p) => p.id === draft.teaserFrom)
          ?.sections.some((s) => s.type === 'hero' && s.video?.src),
        'Projektvideo fehlt'
      );
    requireValid(draft.image.width > 0 && draft.image.height > 0, 'Maße des Titelbilds fehlen');
    const used = new Set<Prepared>();
    let references = 0;
    async function attach(obj: Fields, key: string, owner: Fields) {
      const file = await image(obj[key]);
      requireValid(
        (!owner.width || owner.width === file.asset.width) &&
          (!owner.height || owner.height === file.asset.height),
        'Abweichende Bildmaße'
      );
      obj[key] = privateUrl(file.asset.id);
      used.add(file);
      references++;
    }
    async function walk(obj: Fields) {
      if (Object.hasOwn(obj, 'de') || Object.hasOwn(obj, 'en')) {
        requireValid(
          locales.every((l) => typeof obj[l] === 'string' && obj[l].trim()),
          'Übersetzung fehlt'
        );
      }
      for (const [key, value] of Object.entries(obj)) {
        if (['src', 'srcDark', 'poster'].includes(key)) {
          if (typeof value === 'string') await attach(obj, key, obj);
          else for (const l of locales) await attach(value, l, obj);
        } else if (value && typeof value === 'object') await walk(value);
      }
    }
    await walk(draft);
    for (const lang of locales) resolvePost(draft, lang);
    const digest = createHash('sha256')
      .update(JSON.stringify([raw.status, canonical(draft, ids)]))
      .digest('hex');
    return {
      draft,
      visible: raw.status === 'published' && Date.parse(draft.publishedAt) <= cutoff,
      files: [...used],
      references,
      digest
    };
  }
  return {
    files,
    load,
    diff: (a: Draft, b: Draft) => differences(canonical(a, ids), canonical(b, ids))
  };
}
