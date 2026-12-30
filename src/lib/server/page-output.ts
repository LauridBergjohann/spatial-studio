import { extractSectionText } from '@page-sections/core';
import { mediaPattern, resolveSections, type Fields, type Locale } from '../content.ts';
import { href, type Paths } from '../routes.ts';
import { requireValue, type Item } from './records.ts';
import { project, type Usage, type AssetRow } from './posts.ts';
import { isPhoto } from '../library.ts';

export function pageOutput(
  item: Item,
  doc: Fields,
  l: Locale,
  paths: Paths,
  parents: Item[],
  assets: Map<string, AssetRow>,
  visible: Usage[]
) {
  const name = item.source_key + ' · ' + l.toUpperCase() + ' · ';
  const standard = doc.template === 'standard';
  requireValue(
    standard || (item.kind === 'catalog' && ['existing', 'model'].includes(doc.template)),
    name + 'Vorlage'
  );
  for (const key of ['title', 'description'])
    requireValue(typeof doc[key] === 'string' && doc[key].trim(), name + key + ' fehlt');
  const slugs = paths.get(item.id)!;
  const breadcrumbs = parents
    .filter((p) => !p.draft.position?.home)
    .map((p) => ({ label: p.draft.title[l], href: href(l, paths.get(p.id)![l]) }));
  const payload: Fields = {
    id: item.source_key,
    template: doc.template,
    locale: l,
    slug: slugs[l],
    slugs,
    icon: doc.icon,
    title: doc.title,
    description: doc.description,
    navigationTitle: doc.navigationTitle || doc.title,
    seoTitle: doc.seoTitle || doc.title,
    seoDescription: doc.seoDescription || doc.description,
    searchable: doc.searchable !== false,
    sitemap: doc.sitemap !== false,
    indexable: doc.indexable !== false,
    breadcrumbs: doc.position.home ? [] : [...breadcrumbs, { label: doc.title }]
  };
  if (!standard) return { payload };
  requireValue(doc.sections.length > 0, name + 'Abschnitt fehlt');
  for (const s of doc.sections)
    requireValue(['richText', 'image'].includes(s.type), name + 'Abschnitt ' + s.id);
  const sections = resolveSections(doc.sections, l, true, true);
  payload.sections = project(sections);
  function photos(o: Fields, pointer: string) {
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if (k === 'src' || k === 'srcDark') {
        // Only a declared image role can grant public access.
        if (
          !/^\/sections\/\d+\/image$/.test(pointer) ||
          sections[Number(pointer.split('/')[2])]?.type !== 'image'
        ) {
          delete o[k];
          continue;
        }
        const id = mediaPattern.exec(v)?.[1];
        const f = id && assets.get(id);
        requireValue(f && isPhoto(f.mime) && !f.blocked_at, name + 'Bild fehlt');
        visible.push({ pointer: pointer + '/' + k, role: k, file: id!, medium: f.media_id });
        o[k] = process.env.ORIGIN + '/media/' + id;
        if (k === 'src') {
          o.width = f.width;
          o.height = f.height;
        }
      } else photos(v, pointer + '/' + k);
    }
  }
  photos(payload.sections, '/sections');
  return { payload, search: extractSectionText(sections, { code: true }) };
}
