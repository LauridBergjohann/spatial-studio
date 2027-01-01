import { json } from '@sveltejs/kit';
import { reader } from './db.ts';
import { uuid } from './records.ts';
export async function collections(url: URL, typeId?: string, entryId?: string) {
  const q = url.searchParams;
  const locale = q.get('locale');
  if (
    q.getAll('locale').length !== 1 ||
    !['de', 'en'].includes(locale ?? '') ||
    [...q.keys()].some((k) => k !== 'locale')
  )
    return json({ error: 'invalid_locale' }, { status: 400 });
  if ([typeId, entryId].some((id) => id !== undefined && !uuid.safeParse(id).success))
    return json({ error: 'invalid_id' }, { status: 400 });
  if (!typeId) {
    const { rows } = await reader.query(
      `SELECT s.generation, t.* FROM delivery_site s LEFT JOIN (
 SELECT type_id AS id,(array_agg(payload->>'typeName' ORDER BY (payload->>'typeVersion')::int DESC))[1] AS name,
 count(*)::int AS count FROM delivery_collections WHERE locale=$1 GROUP BY type_id) t ON true ORDER BY t.name,t.id`,
      [locale]
    );
    return json({
      generation: rows[0]?.generation ?? '0',
      locale,
      collections: rows.filter((r) => r.id).map(({ id, name, count }) => ({ id, name, count }))
    });
  }
  const { rows } = await reader.query(
    `SELECT generation,payload FROM delivery_collections WHERE locale=$1 AND type_id=$2 AND ($3::uuid IS NULL OR id=$3) ORDER BY payload->>'title' COLLATE "C",id`,
    [locale, typeId, entryId ?? null]
  );
  if (!rows.length) return json({ error: 'not_found' }, { status: 404 });
  return json({
    generation: rows[0].generation,
    locale,
    ...(entryId ? { entry: rows[0].payload } : { entries: rows.map((r) => r.payload) })
  });
}
