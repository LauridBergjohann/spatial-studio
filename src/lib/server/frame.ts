import type { SitePart } from '../site-query.ts';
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
    ...(rows[0]?.generation != null ? { generation: String(rows[0].generation) } : {}),
    modelVersion: rows.some((x) => x.modern || x.payload?.model || x.payload?.models) ? 1 : 0,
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
    ...(current?.payload.id === 'model-making'
      ? { companion: rows.find((x) => x.payload?.id === 'brick-design')?.payload }
      : {}),
    posts
  };
}
export async function published(
  l: Locale,
  path: string | null,
  discovery = false,
  model: string | null = null,
  parts?: ReadonlySet<SitePart>
) {
  // One MVCC statement pins the active generation and all its components.
  const rows = (
    await reader.query(
      `SELECT s.resolver,s.generation,p.kind,p.path,p.image_mime,CASE WHEN $3 THEN p.search_body END search_body,
 (p.payload ? 'models' OR p.payload ? 'model') modern,
 CASE WHEN ($4::text IS NOT NULL AND p.payload->>'id'=$4 AND p.payload->>'template'='model')
 OR p.path=$2 OR ($7 AND $2 IN ('werkstatt','workshop') AND p.payload->>'id'='vw-t3-california')
 OR ($7 AND $2 IN ('modellbau','model-making') AND p.payload->>'id'='brick-design')
 THEN p.payload ELSE p.payload-'spatial'-'returnStage'-'modelEnvironment'-'sections'-'teaserVideo'-'projectLinks'-'model'-'models' END payload
 FROM delivery_site s LEFT JOIN delivery_pages p ON p.generation=s.generation AND p.locale=$1
 AND (p.kind='menu' OR ($5 AND p.kind='post') OR p.path=$2 OR ($6 AND $2 IS NULL AND $4::text IS NULL AND ($5 OR p.kind <> 'post'))
 OR (p.payload->>'id'=$4 AND p.payload->>'template'='model')
 OR ($7 AND $2 IN ('werkstatt','workshop') AND p.payload->>'id'='vw-t3-california')
 OR ($7 AND $2 IN ('modellbau','model-making') AND p.payload->>'id'='brick-design'))
 ORDER BY p.article_date DESC,p.payload->>'id' COLLATE "C"`,
      [
        l,
        path,
        discovery,
        model,
        !parts || parts.has('posts'),
        !parts || parts.has('pages') || parts.has('models'),
        !parts || parts.has('companion')
      ]
    )
  ).rows;
  if (rows[0]?.resolver === 'studio-blog/4' || !rows.length) return { version: 0 };
  if (rows[0].resolver !== 'studio-pages/1') throw Error('Unbekannte Ausgabe');
  return frame(
    rows.filter((r) => r.kind),
    model
      ? (rows.find((r) => r.payload?.id === model && r.payload.template === 'model')?.path ?? ':missing')
      : path,
    discovery
  );
}
