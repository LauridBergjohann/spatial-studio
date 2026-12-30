import { domainSchema, type Family } from '../domain.ts';
import { type Item, type Client, requireValue, identity, change } from './records.ts';
import type { Fields } from '../content.ts';

export function checkDomain(d: Item) {
  const r = domainSchema.safeParse(d.draft);
  requireValue(
    r.success,
    d.source_key + ' · ' + r.error?.issues.map((x) => x.path.join('/') + ' · ' + x.message).join(', ')
  );
  requireValue(
    r.data.domain === 'model' ? ['page', 'catalog'].includes(d.kind) : d.kind === 'object',
    'Unpassender Dokumenttyp'
  );
  return r.data;
}
export async function register(c: Client, family: Family, code: string, draft: Fields, existing?: Item) {
  requireValue(
    family === draft.domain &&
      (existing === undefined ||
        (existing.kind === 'catalog' &&
          family === 'model' &&
          existing.draft.template === 'model' &&
          !existing.draft.domain)),
    'Zuordnung prüfen'
  );
  const origin = 'domain:' + family;
  if (!existing)
    requireValue(
      !(await c.query('SELECT FROM content_items WHERE origin=$1 AND source_key=$2', [origin, code]))
        .rowCount,
      'Kennung bereits vergeben'
    );
  const doc = existing
    ? await change(c, existing, draft)
    : await identity(c, family === 'model' ? 'page' : 'object', code, draft, 1, 2, origin);
  await c.query('INSERT INTO domain_entries VALUES($1,$2,$3,$4)', [doc.id, doc.kind, family, code]);
  return doc;
}
