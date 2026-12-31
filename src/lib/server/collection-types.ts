import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { type Fields } from '../content.ts';
import { definition, modelPreset, title, validValues } from '../collection-types.ts';
import { type Client, type Item, change, identity, requireValue, uuid } from './records.ts';

// Editor-only definitions and standalone drafts. They do not claim page URLs,
// take part in the Brick catalog or register a new public delivery contract.
const model = { id: 'model', version: 0, draft: modelPreset() };
export async function preset(c: Client) {
  return (
    (
      await c.query(
        "SELECT 'model' id,version,draft FROM content_items WHERE origin='collection-type' AND source_key='model'"
      )
    ).rows[0] ?? model
  );
}
export async function typeList(c: Client) {
  const types = (
    await c.query(
      "SELECT id,version,draft FROM content_items WHERE origin='collection-type' AND source_key<>'model' ORDER BY draft->>'name'"
    )
  ).rows;
  return { types: [await preset(c), ...types] };
}
export async function records(c: Client, id: string) {
  const rows = (
    await c.query(
      "SELECT id,version,draft FROM content_items WHERE origin='collection-entry' AND draft->>'typeId'=$1 ORDER BY draft#>>'{title,de}',id",
      [uuid.parse(id)]
    )
  ).rows;
  return { rows };
}
export function checkValues(fields: Fields[], old: Fields = {}, next: Fields = {}) {
  requireValue(validValues(fields, next), 'Zusatzfelder prüfen.');
  for (const f of fields)
    if (f.hidden)
      requireValue(isDeepStrictEqual(next[f.id], old[f.id]), 'Ausgeblendete Werte bleiben erhalten.');
}
async function find(c: Client, origin: string, id: string) {
  const key = id === 'model' && origin === 'collection-type' ? 'source_key' : 'id';
  const item: Item | undefined = (
    await c.query('SELECT * FROM content_items WHERE origin=$1 AND ' + key + '=$2 FOR UPDATE', [
      origin,
      key === 'id' ? uuid.parse(id) : id
    ])
  ).rows[0];
  return item;
}
export async function configure(c: Client, q: Fields) {
  await c.query('SELECT pg_advisory_xact_lock(40404)');
  if (q.action === 'type') {
    const prior = q.id ? await find(c, 'collection-type', q.id) : undefined;
    const builtIn = q.id === 'model';
    requireValue(
      q.version === (prior?.version ?? 0) && (!q.id || builtIn || prior),
      'Versionskonflikt · Felder neu laden'
    );
    const parsed = definition.safeParse(q.draft);
    requireValue(parsed.success, 'Eindeutige Feldnamen und gültige Werte für alle Felder angeben.');
    const next = parsed.data;
    requireValue(
      builtIn
        ? next.name === 'Modelle' && next.ageLabel && next.ageDefault
        : next.ageLabel === undefined && next.ageDefault === undefined,
      'Modellvorgaben prüfen'
    );
    requireValue(
      !(await typeList(c)).types.some(
        (t: Fields) => t.id !== q.id && t.draft.name.toLowerCase() === next.name.toLowerCase()
      ),
      'Dieser Name ist bereits vergeben.'
    );
    for (const f of prior?.draft.fields ?? []) {
      const item = next.fields.find((x) => x.id === f.id);
      requireValue(
        item?.kind === f.kind && f.choices.every((v: string) => item?.choices.includes(v)),
        'Gespeicherte Felder ausblenden statt löschen. Bestehende Optionen erhalten.'
      );
    }
    const row = prior
      ? await change(c, prior, next)
      : await identity(c, 'object', builtIn ? 'model' : randomUUID(), next, 1, 2, 'collection-type');
    return { id: builtIn ? 'model' : row.id, version: row.version };
  }
  const type = await find(c, 'collection-type', uuid.parse(q.typeId));
  requireValue(
    type && type.source_key !== 'model' && type.version === q.typeVersion,
    'Versionskonflikt · Sammlungstyp neu laden'
  );
  const prior = q.id ? await find(c, 'collection-entry', q.id) : undefined;
  requireValue(
    q.version === (prior?.version ?? 0) && (!q.id || prior?.draft.typeId === type.id),
    'Versionskonflikt · Eintrag neu laden'
  );
  if (q.action === 'discardEntry') {
    requireValue(prior && q.confirm === true, 'Verwerfen bestätigen');
    await c.query("DELETE FROM content_items WHERE id=$1 AND origin='collection-entry' AND version=$2", [
      prior.id,
      prior.version
    ]);
    return { discarded: true, id: prior.id };
  }
  requireValue(q.action === 'entry', 'Aktion prüfen');
  const name = title.parse(q.draft.title);
  requireValue(name.de.trim() || name.en.trim(), 'Titel ergänzen');
  checkValues(type.draft.fields, prior?.draft.attributes, q.draft.attributes);
  const data = {
    typeId: type.id,
    typeVersion: type.version,
    title: name,
    attributes: q.draft.attributes ?? {}
  };
  const row = prior
    ? await change(c, prior, data)
    : await identity(c, 'object', randomUUID(), data, 1, 2, 'collection-entry');
  return { id: row.id, version: row.version };
}
