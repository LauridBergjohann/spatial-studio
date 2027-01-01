import type { Fields, Locale } from '../content.ts';
import { shellParts, type Selection } from '../site-query.ts';
import { digest } from './records.ts';

function findSection(rows: Fields[] | undefined, id: string): Fields | undefined {
  for (const row of rows ?? []) {
    if (row.id === id) return row;
    if (row.type === 'grid') {
      for (const block of row.blocks) {
        const child = findSection(block.sections, id);
        if (child) return child;
      }
    }
  }
}

// Only select published fields from one snapshot. A validator always represents
// the complete localized shell, never a partial set or discovery dictionary.
export function selectedSite(frame: Fields, locale: Locale, selection: Selection, discovery: boolean) {
  const { parts, section, shellVersion } = selection;
  const { version, generation, modelVersion, content, globals, navigation, footer } = frame;
  const result: Fields = { version, generation };
  if (parts.has('content') || parts.has('pages') || parts.has('models'))
    result.modelVersion = modelVersion;
  for (const key of parts) {
    if (key === 'models') result.models = frame.pages.filter((p: Fields) => p.template === 'model');
    else result[key] = frame[key];
  }
  if (section !== null) {
    const row = findSection(content?.sections, section);
    if (!row) return null;
    result.content = { id: content.id, locale, slug: content.slug, sections: [row] };
  }
  if (!discovery && (shellVersion !== null || shellParts.every((k) => parts.has(k)))) {
    const shell = { globals: globals ?? null, navigation: navigation ?? [], footer: footer ?? [] };
    // The global groups have no relative order in the SQL result. Keep menu order
    // significant, but make a different order of identical dictionary keys immaterial.
    const keys = Object.keys(globals ?? {}).sort();
    const current = digest([
      process.env.ORIGIN,
      locale,
      globals ? keys.map((k) => [k, globals[k]]) : null,
      shell.navigation,
      shell.footer
    ]);
    result.shellVersion = current;
    if (shellVersion === current) {
      for (const key of shellParts) delete result[key];
    } else Object.assign(result, shell);
  }
  return result;
}
