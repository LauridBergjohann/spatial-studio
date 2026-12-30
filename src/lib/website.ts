import type { Fields } from './content.ts';
export const groups = {
  brand: ['Allgemein und Marke', 'Kopf, Fußzeile und Autorenangaben'],
  seo: ['SEO und Teilen', 'Seitentitel, Beschreibung und soziale Netzwerke'],
  ui: ['Oberfläche', 'Navigation, Sucheinstellungen, Dialoge und Statusmeldungen'],
  search: ['Suche und Blog', 'Suche, Beiträge, Schlagwörter und Feeds'],
  components: ['Komponenten', 'Medien, Zeitachse und räumliche Bedienung'],
  footer: ['Footer und Profile', 'Fußzeile und externe Profile']
} as const;
export type Group = keyof typeof groups;
export type Rule = { label: string; context: string; params: string[] };
export function errorFor(v: unknown, params: string[]) {
  if (typeof v !== 'string' || !v.trim()) return 'Übersetzung fehlt';
  if (v.length > 4000) return 'Maximal 4.000 Zeichen';
  const rest = v.replace(/\{[a-zA-Z]+\}/g, '');
  if (/[{}]/.test(rest)) return 'Klammern oder Platzhalter prüfen';
  const found = [...v.matchAll(/\{([a-zA-Z]+)\}/g)].map((x) => x[1]);
  for (const k of found) if (!params.includes(k)) return 'Unbekannter Platzhalter {' + k + '}';
  for (const k of params) {
    const n = found.filter((x) => x === k).length;
    if (n !== 1) return '{' + k + '} ' + (n ? 'doppelt' : 'fehlt');
  }
  return '';
}
export const interpolate = (s: string, args: Record<string, string>) =>
  s.replace(/\{([a-zA-Z]+)\}/g, (token, k) => (Object.hasOwn(args, k) ? args[k] : token));
export const example = (s: string) =>
  interpolate(s, {
    title: 'Beispiel',
    step: '2',
    total: '5',
    minutes: '3',
    spacemouse: 'SpaceMouse',
    count: '4'
  });
export function effective(page: Fields, globals: Fields) {
  const t = page.seoTitle || page.title || globals['seo.defaultTitle'] || globals['brand.title'];
  const description =
    page.seoDescription ||
    page.description ||
    globals['seo.description'] ||
    globals['brand.description'];
  const template = globals['seo.template'] || '{title}';
  const title =
    page.fixedTitle || (page.seoTitle && page.seoTitle !== page.title)
      ? t
      : interpolate(template, { title: t });
  return {
    ...page,
    seoTitle: title,
    seoDescription: description,
    titleSource:
      page.fixedTitle || (page.seoTitle && page.seoTitle !== page.title)
        ? 'Dokument'
        : page.title
          ? 'Titel und Vorlage'
          : 'Website',
    descriptionSource:
      page.seoDescription !== page.description && page.seoDescription
        ? 'Dokument'
        : page.description
          ? 'Beschreibung'
          : 'Website',
    socialImage: page.hideSocial
      ? null
      : page.socialImage || page.image?.src || globals['images.share'] || null
  };
}
