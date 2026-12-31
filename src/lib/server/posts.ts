import { extractSectionText } from '@page-sections/core';
import {
  resolvePost,
  parseDraft,
  localize,
  locales,
  mediaPattern,
  type Fields,
  type Locale
} from '../content.ts';
import { requireValue } from './records.ts';
import type { Stored } from './media.ts';
import { searchBody } from './search-body.ts';

import { output } from '../catalogue.ts';
import { isPhoto } from '../library.ts';
// Resolve concrete files only at fields selected by the typed projection.
// The reference index can contain more files (e.g. original PDF sources).
export function delivery(
  value: unknown,
  kind: string,
  base: string,
  assets: Map<string, AssetRow>,
  files: Usage[]
) {
  const dimensions = new Map<Fields, AssetRow>();
  const clean = output(value, kind, base, (role, v, p, parent) => {
    const download = role === 'href' && p.endsWith('/document/href') && mediaPattern.test(v);
    if (!download && !['photo', 'dark', 'paper', 'poster', 'movie', 'captions'].includes(role)) return v;
    const id = typeof v === 'string' && mediaPattern.exec(v)?.[1];
    if (!id && role === 'movie') {
      const u = typeof v === 'string' && URL.parse(v);
      requireValue(
        u && u.protocol === 'https:' && !u.username && !u.password,
        p + ' · Video über HTTPS oder aus Medien wählen'
      );
      if (parent.provider === 'youtube')
        requireValue(
          /^(www\.)?(youtube\.com|youtube-nocookie\.com|youtu\.be)$/.test(u.hostname),
          p + ' · YouTube-Adresse prüfen'
        );
      return v;
    }
    const a = id && assets.get(id);
    requireValue(a && !a.blocked_at, p + ' · Datei fehlt oder gesperrt');
    const valid = download
      ? a.mime === 'application/pdf'
      : role === 'captions'
        ? a.mime === 'text/vtt'
        : role === 'movie'
          ? parent.provider !== 'youtube' && ['video/webm', 'video/mp4'].includes(a.mime)
          : isPhoto(a.mime);
    requireValue(valid, p + ' · Unpassendes Medienprofil');
    if (['photo', 'paper', 'movie'].includes(role)) dimensions.set(parent, a);
    files.push({
      pointer: p,
      role: download
        ? 'download'
        : role === 'movie'
          ? 'video'
          : role === 'captions'
            ? 'captions'
            : role === 'paper'
              ? 'page'
              : p.split('/').at(-1)!,
      file: id as string,
      medium: a.media_id
    });
    return process.env.ORIGIN + '/media/' + id;
  });
  for (const [o, file] of dimensions)
    if (file.width && file.height) {
      o.width = file.width;
      o.height = file.height;
    }
  return clean;
}
export type AssetRow = Stored & {
  media_id: string;
  blocked_at?: Date;
  width: number;
  height: number;
  mime: string;
};
export type Usage = { pointer: string; role: string; file: string; medium: string };
export function postOutput(raw: Fields, lang: Locale, assets: Map<string, AssetRow>, files: Usage[]) {
  const draft = parseDraft(raw);
  const post = resolvePost(draft, lang);
  requireValue(Date.parse(draft.publishedAt) <= Date.now(), 'Beitragsdatum liegt in der Zukunft.');
  post.image = delivery(post.image, 'art', '/image', assets, files);
  post.sections = delivery(post.sections, 'section[]', '/sections', assets, files);
  let teaserVideo: Fields | undefined;
  if (draft.coverVideo) {
    const v = localize(draft.coverVideo, lang);
    requireValue(v.src && v.label.trim(), lang.toUpperCase() + ' · Titelvideo und Beschriftung prüfen');
    teaserVideo = delivery(v, 'video', '/coverVideo', assets, files);
    const match = mediaPattern.exec(v.src);
    const file = match ? assets.get(match[1]) : undefined;
    if (file?.width && file.height)
      Object.assign(teaserVideo!, { width: file.width, height: file.height });
  }
  const words =
    extractSectionText(post.sections, { code: true }).match(/[\p{L}\p{N}]+(?:[.’'-][\p{L}\p{N}]+)*/gu)
      ?.length ?? 0;

  return {
    payload: {
      ...post,
      ...(teaserVideo ? { teaserVideo } : {}),
      minutes: Math.max(1, Math.ceil(words / 200)),
      slugs: { de: draft.slugs.de, en: draft.slugs.en }
    },
    date: post.publishedAt,
    search: searchBody(post.sections),
    mime: assets.get(post.image.src.split('/').at(-1))!.mime
  };
}
