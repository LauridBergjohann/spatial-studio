export const siteParts = {
  content: 'Seiteninhalt',
  globals: 'Website-Texte und Bilder',
  navigation: 'Navigation',
  footer: 'Fußzeile',
  posts: 'Blogvorschauen',
  companion: 'Begleitseite',
  pages: 'Seitenübersicht',
  models: 'Modelle'
} as const;
export type SitePart = keyof typeof siteParts;
export const shellParts = ['globals', 'navigation', 'footer'] as const;
export const versionPattern = /^[a-f0-9]{64}$/;
export const sectionPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export type Selection = {
  parts: Set<SitePart>;
  shellVersion: string | null;
  section: string | null;
};

// A missing selection keeps the original response, including the discovery view.
export function siteSelection(q: URLSearchParams): Selection | null {
  const section = q.get('section'),
    shellVersion = q.get('shellVersion'),
    include = q.get('include');
  if (include === null && section === null && shellVersion === null) return null;
  const detail = q.has('path') || q.has('model');
  const keys = include === null ? [detail ? 'content' : 'pages'] : include.split(',');
  const parts = new Set(keys);
  if (
    ['include', 'shellVersion', 'section', 'view'].some((k) => q.getAll(k).length > 1) ||
    keys.length !== parts.size ||
    keys.some((k) => !Object.hasOwn(siteParts, k)) ||
    (detail
      ? parts.has('pages') || parts.has('models')
      : parts.has('content') || parts.has('companion')) ||
    (q.has('view') && (q.get('view') !== 'discovery' || detail || shellVersion !== null)) ||
    (shellVersion !== null && !versionPattern.test(shellVersion)) ||
    (section !== null &&
      (!parts.has('content') || section.length > 500 || !sectionPattern.test(section)))
  )
    throw Error('Auswahl der Seiteninhalte prüfen');
  return { parts: parts as Set<SitePart>, shellVersion, section };
}
