import {
  editors,
  localize,
  resolveSections,
  type Fields,
  type Locale,
  type Section,
  type Asset
} from './content.ts';
import { deserialize } from '$app/forms';

export function label(s: Section) {
  return Object.hasOwn(editors, s.type) ? editors[s.type as keyof typeof editors] : s.type;
}
export { translated } from './document.ts';
export { createSection as sectionOf } from './catalogue.ts';
export function move<T>(rows: T[], from: number, to: number) {
  if (to < 0 || to >= rows.length) return;
  rows.splice(to, 0, rows.splice(from, 1)[0]);
}
export function preview(section: Section, lang: Locale, dark: boolean) {
  try {
    const row = resolveSections([section], lang, false)[0];
    function chooseImage(obj: Fields) {
      if (obj.srcDark) {
        if (dark) obj.src = obj.srcDark;
        delete obj.srcDark;
      }
      for (const value of Object.values(obj)) if (value && typeof value === 'object') chooseImage(value);
    }
    chooseImage(row);
    return { rows: [{ reading: true, ...row }] };
  } catch (error) {
    return { message: error instanceof Error ? error.message : 'Section prüfen' };
  }
}
export async function action<T>(name: string, body: FormData): Promise<T> {
  const response = await fetch('?/' + name, {
    method: 'POST',
    body,
    headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }
  });
  if (response.status === 401)
    throw new Error('Sitzung abgelaufen. Exportiere den Entwurf vor der erneuten Anmeldung.');
  if (response.status === 413) throw new Error('Datei zu groß. Höchstens 12 MiB je Bild.');
  const result = deserialize(await response.text());
  if (result.type === 'success') return result.data as T;
  throw new Error(result.type === 'failure' ? String(result.data?.message) : 'Aktion fehlgeschlagen.');
}
export function title(section: Section, lang: Locale) {
  return localize(section.title, lang) || label(section);
}
