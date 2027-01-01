import { details } from '../detail.ts';
import { definition, title, validValues } from '../collection-types.ts';
import type { Fields, Locale } from '../content.ts';
import { type Item, requireValue, uuid } from './records.ts';

export function releaseSchema(draft: Fields) {
  const { name, fields } = definition.parse(draft);
  return { name, fields: fields.filter((f) => !f.hidden) };
}

export function collectionOutput(item: Item, locale: Locale) {
  const d = item.draft;
  const { name, fields } = releaseSchema(d.delivery);
  const titles = title.parse(d.title);
  const visible = Object.fromEntries(
    fields.filter((f) => Object.hasOwn(d.attributes, f.id)).map((f) => [f.id, d.attributes[f.id]])
  );
  requireValue(validValues(fields, visible), 'Zusatzfelder prüfen.');
  requireValue(titles.de.trim() && titles.en.trim(), 'Titel für DE und EN ergänzen.');
  return {
    id: item.id,
    version: item.version,
    locale,
    title: titles[locale],
    ...details(d, locale),
    typeId: uuid.parse(d.typeId),
    typeName: name,
    typeVersion: d.typeVersion,
    fields: fields.map(({ id, name, kind, choices }) => ({
      id,
      name,
      kind,
      ...(kind === 'choice' ? { choices } : {}),
      value: (kind === 'translated' ? visible[id]?.[locale] : visible[id]) ?? null
    }))
  };
}
