import type { Fields } from './content.ts';
export async function collection(query = '', body?: Fields): Promise<Fields> {
  const r = await fetch(
    '/collections' + query,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {}
  );
  if (r.status === 401) throw Error('Sitzung abgelaufen. Anmelden und erneut versuchen.');
  const data = await r.json();
  if (!r.ok) throw Error(data.message);
  return data;
}
export function display(x: Fields | undefined, l: string) {
  return x
    ? (x.code ? x.code + ' · ' : '') + (x.title?.[l] || x.title?.de || x.title?.en || x.source_key)
    : 'Auswählen';
}
