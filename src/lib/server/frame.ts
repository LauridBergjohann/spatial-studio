import { decorated, dictionary } from './website.ts';
import { reader } from './db.ts';
import type { Fields, Locale } from '../content.ts';
export function frame(rows: Fields[], path: string | null, discovery = false) {
  const globals = dictionary(rows);
  rows = decorated(rows);
  const current = rows.find((x) => x.path === path && x.kind !== 'menu');
  const menu = (area: string) =>
    rows.find((x) => x.kind === 'menu' && x.payload.area === area)?.payload.items;
  const posts = rows
    .filter((x) => x.kind === 'post')
    .map((x) => {
      const { sections, teaserVideo, projectLinks, ...p } = x.payload;
      return { ...p, imageMime: x.image_mime, ...(discovery ? { body: x.search_body } : {}) };
    });
  return {
    version: 1,
    ...(globals
      ? {
          globals: discovery
            ? Object.fromEntries(
                Object.entries(globals).filter(([k]) =>
                  /^(tags|feed|search)\.|^images\.logoLight$/.test(k)
                )
              )
            : globals
        }
      : {}),
    ...(path === null
      ? {
          pages: rows
            .filter((x) => ['catalog', 'page'].includes(x.kind))
            .map((x) => ({ ...x.payload, ...(discovery ? { body: x.search_body } : {}) }))
        }
      : {}),
    navigation: menu('main'),
    footer: menu('footer'),
    content: current?.payload ?? null,
    ...(current?.payload.id === 'workbench'
      ? {
          companion: rows.find(
            (x) => x.payload?.id === 'vw-t3-california' && x.payload.template === 'standard'
          )?.payload
        }
      : {}),
    posts
  };
}
export async function published(l: Locale, path: string | null, discovery = false) {
  // One MVCC statement pins the active generation and all its components.
  const rows = (
    await reader.query(
      `SELECT s.resolver,p.kind,p.path,p.image_mime,CASE WHEN $3 THEN p.search_body END search_body,
 CASE WHEN p.path IS DISTINCT FROM $2 AND NOT ($2 IS NOT NULL AND $2 IN ('werkstatt','workshop') AND p.payload->>'id'='vw-t3-california') THEN p.payload-'sections'-'teaserVideo'-'projectLinks' ELSE p.payload END payload
 FROM delivery_site s LEFT JOIN delivery_pages p ON p.generation=s.generation AND p.locale=$1
 AND (p.kind IN ('menu','post') OR p.path=$2 OR $2 IS NULL OR ($2 IN ('werkstatt','workshop') AND p.payload->>'id'='vw-t3-california'))
 ORDER BY p.article_date DESC,p.payload->>'id' COLLATE "C"`,
      [l, path, discovery]
    )
  ).rows;
  if (rows[0]?.resolver === 'studio-blog/4' || !rows.length) return { version: 0 };
  if (rows[0].resolver !== 'studio-pages/1') throw Error('Unbekannte Ausgabe');
  return frame(rows, path, discovery);
}
