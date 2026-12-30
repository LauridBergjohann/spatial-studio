import type { Fields, Section } from './content.ts';
import { sectionKeys } from './section-keys.ts';

// Preserve the other locale on the first edit of a neutral string or list.
export function translated(obj: Fields, key: string, lang: 'de' | 'en', value: any) {
  const old = obj[key];
  const localized =
    old && typeof old === 'object' && !Array.isArray(old) && ('de' in old || 'en' in old);
  obj[key] = { ...(localized ? old : { de: old ?? '', en: old ?? '' }), [lang]: value };
}
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
export function copySection(row: Section, own: string) {
  const copy = clone(row),
    anchors = new Map<string, string>();
  function rename(s: Fields) {
    const id = 'section-' + crypto.randomUUID();
    for (const prev of [s.id, ...(s.aliases ?? [])]) anchors.set(prev, id);
    s.id = id;
    delete s.aliases;
    if (s.type === 'grid')
      for (const block of s.blocks) {
        block.id = 'block-' + crypto.randomUUID();
        for (const child of block.sections) rename(child);
      }
  }
  rename(copy);
  function walk(v: any) {
    if (!v || typeof v !== 'object') return;
    if (v.targetId === own && anchors.has(v.anchor)) v.anchor = anchors.get(v.anchor);
    if (v.pageId === own && anchors.has(v.sectionId)) v.sectionId = anchors.get(v.sectionId);
    if (typeof v.href === 'string' && v.href.startsWith('#') && anchors.has(v.href.slice(1)))
      v.href = '#' + anchors.get(v.href.slice(1));
    for (const item of Object.values(v)) walk(item);
  }
  walk(copy);
  sectionKeys([copy], true);
  return copy;
}
export function recover(d: Fields, name: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name + '-entwurf.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
export function editAnchor(s: Fields) {
  const next = prompt('Neuer Anker. Der bisherige Name bleibt als Alias erhalten.', s.id);
  if (!next || next === s.id) return false;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(next)) {
    alert('Kleinbuchstaben, Zahlen und Bindestriche verwenden.');
    return false;
  }
  s.aliases = [...(s.aliases ?? []).filter((a: string) => a !== next), s.id];
  s.id = next;
  return true;
}
export type RecordChange = () => void;
