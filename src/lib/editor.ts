import {
  trans,
  editors,
  localize,
  resolveSections,
  type Fields,
  type Locale,
  type Section,
  type Asset,
  privateUrl
} from './content.ts';
import { deserialize } from '$app/forms';

export function label(s: Section) {
  return Object.hasOwn(editors, s.type) ? editors[s.type as keyof typeof editors] : s.type;
}
export function translated(obj: Fields, key: string, lang: Locale, value: string) {
  const old = obj[key];
  obj[key] = { ...(typeof old === 'string' ? trans(old, old) : (old ?? trans())), [lang]: value };
}
export function sectionOf(type: string, assets: Asset[]): Section {
  function image(i = 0) {
    const asset = assets[i] ?? assets[0];
    return {
      src: asset ? privateUrl(asset.id) : '',
      alt: trans(),
      width: asset?.width,
      height: asset?.height
    };
  }
  const s: Section = { id: 'section-' + crypto.randomUUID(), type, layout: 'wide', spacing: 'normal' };
  const blocks = [{ type: 'paragraph', text: trans() }];
  switch (type) {
    case 'richText':
      return { ...s, title: trans('Text', 'Text'), blocks };
    case 'image':
      return { ...s, title: trans('Bild', 'Image'), image: image() };
    case 'mediaText':
      return {
        ...s,
        title: trans('Bild und Text', 'Image and text'),
        media: { kind: 'image', image: image() },
        mediaSide: 'left',
        mediaWidth: 50,
        content: { blocks }
      };
    case 'comparison':
      return {
        ...s,
        title: trans('Bildvergleich', 'Image comparison'),
        comparison: {
          a: { image: image(), label: trans('Vorher', 'Before') },
          b: { image: image(1), label: trans('Nachher', 'After') },
          mode: 'slider',
          position: 50,
          description: trans(),
          unavailable: trans('Bild nicht verfügbar', 'Image unavailable')
        }
      };
    default:
      return {
        ...s,
        type: 'heading',
        title: trans('Überschrift', 'Heading'),
        headline: trans('Überschrift', 'Heading')
      };
  }
}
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
