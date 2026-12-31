import type { Fields, Locale } from './content.ts';
import { localize } from './content.ts';
import { translated } from './document.ts';

// A flow ends at a structured component. Components outside it keep their own editors.
export const prose = (b: Fields) => b?.type === 'paragraph' || b?.type === 'list';
export function groups(rows: Fields[]) {
  const all: { start: number; size: number; flow: boolean; block: Fields }[] = [];
  rows.forEach((block, i) => {
    const prior = all.at(-1),
      flow = prose(block);
    if (flow && prior?.flow) prior.size++;
    else all.push({ start: i, flow, size: 1, block });
  });
  return all;
}
export function localRows(obj: Fields, lang: Locale) {
  return Array.isArray(obj.blocks) ? obj.blocks : obj.blocks?.[lang];
}
export const paragraph = (text: unknown = '') => ({ type: 'paragraph', text });
export function changeRows(
  obj: Fields,
  lang: Locale,
  single: boolean,
  index: number,
  count: number,
  values: Fields[]
) {
  const rows = localRows(obj, lang);
  if (!rows) throw Error('Absatz nicht mehr vorhanden');
  if (single || !Array.isArray(obj.blocks)) {
    rows.splice(index, count, ...values);
    return;
  }
  // Keep shared structure while a text-only edit fits its existing slots.
  if (
    values.length === count &&
    values.every((v, i) => {
      const b = localize(rows[index + i], lang),
        k = v.type === 'list' ? 'items' : 'text';
      const shape = (x: Fields) =>
        JSON.stringify(
          Object.keys(x)
            .filter((name) => name !== k)
            .sort()
            .map((name) => [name, x[name]])
        );
      return shape(b) === shape(v);
    })
  ) {
    values.forEach((v, i) => {
      const k = v.type === 'list' ? 'items' : 'text';
      if (JSON.stringify(localize(rows[index + i][k], lang)) !== JSON.stringify(v[k]))
        translated(rows[index + i], k, lang, v[k]);
    });
    return;
  }
  const both = { de: localize(rows, 'de'), en: localize(rows, 'en') };
  both[lang].splice(index, count, ...values);
  obj.blocks = both;
}
export function readIntro(obj: Fields, l: Locale, description: boolean): Fields[] {
  const rich = localize(obj[description ? 'description' : 'introductionContent'], l);
  const plain = description ? rich : localize(obj.introduction, l);
  return rich?.blocks ?? [paragraph(typeof plain === 'string' ? plain : '')];
}
export function writeIntro(obj: Fields, l: Locale, description: boolean, blocks: Fields[]) {
  const field = description ? 'description' : 'introductionContent',
    plain = description ? field : 'introduction';
  const rich = localize(obj[field], l);
  if (
    !rich?.blocks &&
    blocks.length === 1 &&
    blocks[0].type === 'paragraph' &&
    typeof blocks[0].text === 'string' &&
    !blocks[0].variant
  ) {
    translated(obj, plain, l, blocks[0].text);
    return;
  }
  const other = l === 'de' ? 'en' : 'de';
  const paired = {
    [other]: localize(obj[field], other),
    [l]: { ...(rich?.blocks ? rich : {}), blocks }
  };
  if (!description && obj.introduction !== undefined && !rich?.blocks) {
    const sibling = localize(obj.introduction, other);
    if (sibling && !paired[other]) paired[other] = { blocks: [paragraph(sibling)] };
    // Keep a competing legacy value for the other language until explicitly reviewed.
    if (sibling && localize(obj[field], other)) obj.introduction = { [other]: sibling };
    else delete obj.introduction;
  }
  obj[field] = paired;
}
