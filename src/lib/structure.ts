import type { Fields } from './content.ts';
export async function request(query: string, body?: Fields): Promise<Fields> {
  const r = await fetch(
    '/structure' + query,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {}
  );
  if (r.status === 401) throw Error('Sitzung abgelaufen. Anmelden und erneut versuchen.');
  const data = await r.json();
  if (!r.ok) throw Error(data.message);
  return data;
}
