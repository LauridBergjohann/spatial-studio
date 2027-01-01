import type { Fields } from './content.ts';
import { activeBlock } from './detail.ts';
import { selectModels } from './model-query.ts';
export function recommendations(d: Fields, pool: Fields[], id: string, lang: 'de' | 'en') {
  return d.query ? selectModels(pool, lang, d.query, { ...d, id }, d.related ?? []) : (d.related ?? []);
}
function hasRecommendations(d: Fields, pool: Fields[], id: string) {
  try {
    return recommendations(d, pool, id, 'de').length > 0;
  } catch {
    return false;
  } // Invalid drafts remain editable. Projection rejects the query itself.
}
export const slots: Record<string, string> = {
  home: 'Desk und Begrüßung an Position 1 und 2',
  projects: 'Projekt-Hero und Projektbibliothek',
  career: 'Erster Aufmacher für den Werdegang',
  blog: 'Redaktioneller Kopf vor dynamischen Beiträgen',
  'model-making': 'Modellübersicht und Themenkarten',
  'brick-design': 'Einleitung unter dem erzeugten Modellraster',
  workbench: 'Werkstatt mit räumlichem Aufmacher',
  'vw-t3-california': 'Modell und Beschreibung'
};
// Both the validation pass and the lightweight picker use the effective template.
export function generatedAnchors(
  key: string,
  template?: string,
  d?: Fields,
  pool: Fields[] = [],
  id = ''
): string[] {
  if (template === 'model' && d?.domain === 'model')
    return [
      ...['description', 'included', 'assembly-instructions', 'parts-list', 'related'].filter((k) =>
        activeBlock(d, k)
      ),
      'credits',
      ...(activeBlock(d, 'description') && d.story?.articles?.length ? ['features'] : []),
      ...(activeBlock(d, 'related') && hasRecommendations(d, pool, id) ? ['more-designs'] : []),
      ...(activeBlock(d, 'related') ? (d.collections ?? []) : []).map(
        (_: unknown, i: number) => 'collection-' + (i + 1)
      )
    ];
  return key === 'brick-design' && template === 'standard' ? ['page-heading', 'brick-builds'] : [];
}
export function slotError(key: string, rows: Fields[]) {
  const spec: Record<string, string[][]> = {
    home: [
      ['heading', 'desk'],
      ['heading', 'welcome']
    ],
    projects: [['hero'], ['cardGrid', 'project-library']],
    career: [['hero']],
    blog: [['heading', 'blog-overview']],
    'model-making': [
      ['heading', 'model-making-intro'],
      ['cardGrid', 'model-topics']
    ],
    'brick-design': [['richText', 'brick-design-intro']],
    workbench: [['heading', 'workbench-hero']],
    'vw-t3-california': [
      ['heading', 'overview'],
      ['richText', 'vw-t3-california-intro']
    ]
  };
  for (const [i, [type, id]] of (spec[key] ?? []).entries())
    if (rows[i]?.type !== type || (id && rows[i]?.id !== id))
      return 'Position ' + (i + 1) + ' benötigt ' + type + (id ? ' #' + id : '');
  if (key === 'model-making' && !rows[1].list?.some((x: Fields) => x.id === 'brick-design'))
    return 'Karte für die Modellszene fehlt';
  const reserved = generatedAnchors(key, 'standard');
  const conflict = (sections: Fields[]): boolean =>
    sections.some(
      (s) =>
        reserved.includes(s.id) ||
        s.aliases?.some((a: string) => reserved.includes(a)) ||
        (s.type === 'grid' && s.blocks?.some((b: Fields) => conflict(b.sections ?? [])))
    );
  if (reserved.length && conflict(rows)) return 'Anker für generierten Modellkatalog reserviert';
  return '';
}
