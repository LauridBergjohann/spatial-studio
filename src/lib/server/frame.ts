import { reader } from './db.ts';
import type { Fields, Locale } from '../content.ts';
export function frame(rows: Fields[], path: string | null) {
  const current = rows.find((x) => x.path === path && x.kind !== 'menu');
  const menu = (area: string) =>
    rows.find((x) => x.kind === 'menu' && x.payload.area === area)?.payload.items;
  const posts = rows
    .filter((x) => x.kind === 'post')
    .map((x) => {
      const { sections, ...p } = x.payload;
      return { ...p, imageMime: x.image_mime };
    });
  return {
    version: 1,
    navigation: menu('main'),
    footer: menu('footer'),
    content: current?.payload ?? null,
    posts
  };
}
export async function published(l: Locale, path: string | null) {
  // One MVCC statement pins the active generation and all its components.
  const rows = (
    await reader.query(
      `SELECT s.resolver,p.kind,p.path,p.image_mime,
 CASE WHEN p.kind='post' AND p.path IS DISTINCT FROM $2 THEN p.payload-'sections' ELSE p.payload END payload
 FROM delivery_site s LEFT JOIN delivery_pages p ON p.generation=s.generation AND p.locale=$1
 AND (p.kind IN ('menu','post') OR p.path=$2)
 ORDER BY p.article_date DESC,p.payload->>'id' COLLATE "C"`,
      [l, path]
    )
  ).rows;
  if (rows[0]?.resolver === 'studio-blog/4' || !rows.length) return { version: 0 };
  if (rows[0].resolver !== 'studio-pages/1') throw Error('Unbekannte Ausgabe');
  return frame(rows, path);
}
