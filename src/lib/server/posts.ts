import { extractSectionText } from '@page-sections/core';
import { resolvePost, parseDraft, locales, mediaPattern, type Fields, type Locale } from '../content.ts';
import { requireValue } from './records.ts';
import type { Stored } from './media.ts';
import { searchBody } from './search-body.ts';

import { output } from '../catalogue.ts';
export function project(obj: any) {
  return output(obj, Array.isArray(obj) ? 'section[]' : 'art');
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
  post.image = project(post.image);
  post.sections = project(post.sections);
  const words =
    extractSectionText(post.sections, { code: true }).match(/[\p{L}\p{N}]+(?:[.’'-][\p{L}\p{N}]+)*/gu)
      ?.length ?? 0;
  function prepare(obj: Fields, pointer: string) {
    for (const [key, value] of Object.entries(obj)) {
      const p = pointer + '/' + key;
      if (value && typeof value === 'object') prepare(value, p);
      if (key !== 'src' && key !== 'srcDark') continue;
      const id = mediaPattern.exec(value)?.[1];
      const file = id && assets.get(id);
      requireValue(
        file && ['image/png', 'image/jpeg', 'image/webp'].includes(file.mime) && !file.blocked_at,
        p + ' · Bild fehlt oder gesperrt'
      );
      files.push({ pointer: p, role: key, file: id!, medium: file.media_id });
      if (key === 'src') {
        obj.width = file.width;
        obj.height = file.height;
      }
      obj[key] = process.env.ORIGIN + '/media/' + id;
    }
  }
  prepare(post.image, '/image');
  prepare(post.sections, '/sections');
  return {
    payload: {
      ...post,
      minutes: Math.max(1, Math.ceil(words / 200)),
      slugs: { de: draft.slugs.de, en: draft.slugs.en }
    },
    date: post.publishedAt,
    search: searchBody(post.sections),
    mime: assets.get(post.image.src.split('/').at(-1))!.mime
  };
}
