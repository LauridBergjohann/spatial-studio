import { z } from 'zod';
import { type Fields, trans } from './content.ts';

export const kinds = {
  text: 'Text',
  translated: 'Text · DE und EN',
  number: 'Zahl',
  toggle: 'Ja / Nein',
  choice: 'Auswahl'
};
export const modelPreset = () => ({
  name: 'Modelle',
  ageLabel: 'Mindestalter',
  ageDefault: 6,
  fields: [] as Fields[]
});
export function newType(): Fields {
  return { name: '', fields: [] };
}
const label = z.string().trim().min(1).max(100);
const field = z
  .strictObject({
    id: z.uuid(),
    name: label,
    kind: z.enum(['text', 'number', 'translated', 'choice', 'toggle']),
    hidden: z.boolean(),
    choices: z.array(label).max(80)
  })
  .refine(
    (x) => x.kind !== 'choice' || (x.choices.length > 0 && new Set(x.choices).size === x.choices.length)
  );
export const definition = z
  .strictObject({
    name: label,
    ageLabel: label.optional(),
    ageDefault: z.int().min(1).max(120).optional(),
    fields: z.array(field).max(60)
  })
  .refine(
    (x) =>
      new Set(x.fields.map((f) => f.id)).size === x.fields.length &&
      new Set(x.fields.filter((f) => !f.hidden).map((f) => f.name.toLowerCase())).size ===
        x.fields.filter((f) => !f.hidden).length
  );
export function blankEntry() {
  return { title: trans(), attributes: {} as Fields };
}
export const title = z.strictObject({ de: z.string().max(250), en: z.string().max(250) });
const text = z.string().max(5000);
const formats = {
  text,
  number: z.number().finite(),
  toggle: z.boolean(),
  translated: z.strictObject({ de: text, en: text }),
  choice: label
};
export function validValues(fields: Fields[], values: Fields) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) return false;
  return Object.entries(values).every(([key, v]) => {
    const f = fields.find((x) => x.id === key);
    return (
      f &&
      formats[f.kind as keyof typeof formats].safeParse(v).success &&
      (f.kind !== 'choice' || f.choices.includes(v))
    );
  });
}
