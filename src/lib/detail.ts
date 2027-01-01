import { ContentError, type Fields, type Section } from './content.ts';
export const blocks: Record<string, string> = {
  description: 'Geschichte',
  included: 'Enthaltene Elemente',
  'assembly-instructions': 'Anleitung',
  'parts-list': 'Teile',
  related: 'Empfehlungen und Sammlungen'
};
export const activeBlock = (d: Fields, k: string) => !d.detailOrder || d.detailOrder.includes(k);
export function detailOrder(d: Fields): string[] {
  const ids = (d.sections ?? []).map((s: Section) => s.id);
  return d.domain === 'model' ? (d.detailOrder ?? [...Object.keys(blocks), ...ids]) : ids;
}
// Only optional editorial fields may cross from a draft into the public projection.
export function checkDetails(d: Fields) {
  for (const k of ['subtitle', 'eyebrow', 'description']) {
    const v = d[k];
    if (
      v !== undefined &&
      (!v ||
        Object.keys(v).length !== 2 ||
        ['de', 'en'].some((l) => typeof v[l] !== 'string' || v[l].length > 10000))
    )
      throw new ContentError('Text in beiden Sprachen prüfen · ' + k);
  }
  const rows = d.sections ?? [];
  if (
    !Array.isArray(rows) ||
    rows.length > 500 ||
    rows.some(
      (s) =>
        !s ||
        typeof s.id !== 'string' ||
        typeof s.type !== 'string' ||
        Object.hasOwn(blocks, s.id) ||
        s.id === 'credits'
    )
  )
    throw new ContentError('Ungültige Detail-Sections');
  const ids = rows.map((s) => s.id);
  const order = detailOrder(d);
  if (
    !Array.isArray(order) ||
    new Set(ids).size !== ids.length ||
    new Set(order).size !== order.length ||
    ids.some((id) => !order.includes(id)) ||
    order.some((id) => !ids.includes(id) && !Object.hasOwn(blocks, id))
  )
    throw new ContentError('Reihenfolge der Detail-Sections prüfen');
}
export function details(d: Fields, l: string) {
  const output: Fields = {};
  for (const k of ['subtitle', 'eyebrow', 'description']) {
    const text = d[k]?.[l];
    if (typeof text === 'string' && text.trim()) output[k] = text;
  }
  return output;
}
