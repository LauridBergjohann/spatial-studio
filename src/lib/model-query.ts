import { querySchema } from './domain.ts';
import { type Fields, type Locale, ContentError } from './content.ts';
export function selectModels(
  pool: Fields[],
  lang: Locale,
  input: unknown,
  own?: Fields,
  manual: Fields[] = []
): Fields[] {
  const parsed = querySchema.safeParse(input);
  if (!parsed.success) throw new ContentError('Listenquelle, Serie oder Grenze prüfen');
  const q = parsed.data;
  if (q.name === 'similar' && !own) throw new ContentError('Bezugsmodell fehlt');
  const index = new Map(pool.map((x) => [x.id, x]));
  const skip = new Set([own?.id, ...(q.exclude ?? []).map((x) => x.id)]);
  const fixed = manual.map((r) => {
    if (skip.has(r.id) || !index.has(r.id))
      throw new ContentError('Empfehlung fehlt, ist doppelt oder ausgeschlossen');
    skip.add(r.id);
    return index.get(r.id)!;
  });
  if (fixed.length > q.limit) throw new ContentError('Mehr feste Modelle als Plätze');
  const compare = new Intl.Collator(lang, { numeric: true });
  const similar = (x: Fields) =>
    Number(!!own?.seriesId && x.seriesId === own.seriesId) * 2 +
    Number(x.designerId === own?.designerId);
  const sorted = pool
    .filter(
      (x) =>
        !skip.has(x.id) &&
        (q.name !== 'series' || q.seriesId === x.seriesId) &&
        (q.name !== 'similar' || similar(x) > 0)
    )
    .sort(
      (a, b) =>
        (q.name === 'similar' ? similar(b) - similar(a) : 0) ||
        (q.order === 'title'
          ? compare.compare(a.title[lang], b.title[lang])
          : Number(a[q.order]) - Number(b[q.order])) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
  return [...fixed, ...sorted].slice(0, q.limit);
}
export function listChanges(a: Fields | undefined, b: Fields) {
  const lists = (x: Fields | undefined) => {
    const result = new Map<string, Fields[]>();
    if (x?.models) result.set('Übersicht', x.models);
    if (x?.model) result.set('Empfehlungen', x.model.related);
    x?.model?.collections.forEach((g: Fields, i: number) => result.set('Sammlung ' + (i + 1), g.list));
    const walk = (rows: Fields[]) => {
      for (const r of rows) {
        if (r.type === 'cardGrid') result.set('#' + r.id, r.list);
        if (r.type === 'grid') for (const block of r.blocks) walk(block.sections);
      }
    };
    walk(x?.sections ?? []);
    return result;
  };
  const before = lists(a),
    after = lists(b),
    out: Fields[] = [];
  for (const list of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(list) ?? [],
      now = after.get(list) ?? [];
    const ix = (rows: Fields[]) => new Map(rows.map((x, i) => [x.id, i]));
    const prev = ix(old),
      next = ix(now);
    for (const id of new Set([...prev.keys(), ...next.keys()])) {
      const i = prev.get(id),
        j = next.get(id);
      if (i === j) continue;
      const card = j === undefined ? old[i!] : now[j];
      out.push({
        list,
        name: card.name ?? card.title ?? id,
        from: i === undefined ? null : i + 1,
        to: j === undefined ? null : j + 1,
        reason:
          i === undefined
            ? 'Neu in der Auswahl'
            : j === undefined
              ? 'Auswahl oder Grenze verlassen'
              : 'Reihenfolge geändert'
      });
    }
  }
  return out;
}
