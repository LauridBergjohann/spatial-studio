import { validatePage } from '@page-sections/core/validation';
import { searchBody } from './search-body.ts';
import { slotError } from '../slots.ts';
import { resolveSections, type Fields, type Locale } from '../content.ts';
import { href, type Paths } from '../routes.ts';
import { requireValue, type Item } from './records.ts';
import { delivery, type Usage, type AssetRow } from './posts.ts';

export function detailSections(doc: Fields, l: Locale, assets: Map<string, AssetRow>, files: Usage[]) {
  const sections = resolveSections(doc.sections, l, true, true);
  const issue = validatePage({ title: doc.title, sections })[0];
  requireValue(!issue, l + ' · ' + issue?.path.join('.') + ' · ' + issue?.code);
  return delivery(sections, 'section[]', '/sections', assets, files);
}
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
    standard ||
      (item.kind === 'page' && doc.domain === 'model' && doc.template === 'model') ||
      (item.kind === 'catalog' && ['existing', 'model'].includes(doc.template)),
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
    ...(doc.seoTitle ? { fixedTitle: true } : {}),
    ...(doc.hideSocial ? { hideSocial: true } : {}),
    searchable: doc.searchable !== false,
    sitemap: doc.sitemap !== false,
    indexable: doc.indexable !== false,
    breadcrumbs: doc.position.home ? [] : [...breadcrumbs, { label: doc.title }]
  };
  if (doc.domain === 'model' && doc.sections?.length)
    payload.sections = detailSections(doc, l, assets, visible);
  if (!standard) return { payload };
  requireValue(doc.sections.length > 0, name + 'Abschnitt fehlt');
  for (const key of ['pageTitle', 'bodySpacing', 'bodyLayout'])
    if (doc[key] !== undefined) payload[key] = doc[key];
  const mismatch =
    item.kind === 'catalog' && doc.sectionSpec ? slotError(item.source_key, doc.sections) : '';
  requireValue(!mismatch, name + mismatch);
  const sections = resolveSections(doc.sections, l, true, true);
  const error = validatePage({ title: doc.title, sections })[0];
  requireValue(!error, name + error?.path.join('.') + ' · ' + error?.code);
  payload.sections = delivery(sections, 'section[]', '/sections', assets, visible);
  if (doc.sectionSpec) {
    // Preserve catalogue order for equal search scores after leaving the legacy file reader.
    if (Number.isSafeInteger(doc.rank)) payload.searchOrder = doc.rank;
    const first = payload.sections
      .map((s: Fields) =>
        s.type === 'mediaText' && s.media.kind === 'document'
          ? s.media.document.pages[0]?.src
          : s.image?.src
      )
      .find(Boolean);
    if (first) payload.searchImage = first;
  }
  return { payload, search: searchBody(sections) };
}
