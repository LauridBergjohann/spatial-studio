import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { checkDetails } from '../detail.ts';
import { sectionAssets } from './structure.ts';
import { type Fields } from '../content.ts';
import { definition, modelPreset, title, validValues } from '../collection-types.ts';
import { type Client, type Item, change, identity, requireValue, uuid } from './records.ts';

import { state, prepare, activate, reindex } from './publication.ts';
import { releaseSchema } from './collection-output.ts';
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
  const { generation } = await state(c);
  const rows = (
    await c.query(
      `SELECT d.id,d.version,d.draft-'delivery' draft,r.version live,r.snapshot->>'typeVersion' schema_version,
     EXISTS(SELECT FROM core_revisions WHERE document_id=d.id) protected
     FROM content_items d LEFT JOIN release_members m ON m.document_id=d.id AND m.release_id=(SELECT release_id FROM activations JOIN active_release USING(generation))
     LEFT JOIN core_revisions r ON r.id=m.revision_id
     WHERE d.origin='collection-entry' AND d.draft->>'typeId'=$1 ORDER BY d.draft#>>'{title,de}',d.id`,
      [uuid.parse(id)]
    )
  ).rows;
  return {
    rows,
    generation,
    assets: await sectionAssets(
      c,
      rows.map((r) => r.draft.sections)
    )
  };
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
  if (q.action === 'publishEntry' || q.action === 'withdrawEntry') {
    requireValue(prior && q.confirm === true, 'Freigabe bestätigen');
    const active = await state(c);
    requireValue(active.generation === q.generation, 'Versionskonflikt · Veröffentlichung geändert');
    const remove = q.action === 'withdrawEntry';
    let item = prior;
    if (remove) {
      requireValue(
        (
          await c.query('SELECT FROM release_members WHERE release_id=$1 AND document_id=$2', [
            active.release_id,
            item.id
          ])
        ).rowCount,
        'Keine aktive Veröffentlichung.'
      );
    } else {
      // Pin the reviewed fields on this entry only. Later type edits must never
      // expose values from a sibling, including after a rollback.
      const schema = releaseSchema(type.draft);
      if (!isDeepStrictEqual(schema, item.draft.delivery) || item.draft.typeVersion !== type.version)
        item = await change(c, item, { ...item.draft, typeVersion: type.version, delivery: schema });
    }
    const candidate = await prepare(c, [{ id: item.id, version: item.version, remove }], {
      collectionEntry: item.id
    });
    const generation = await activate(c, candidate);
    return { id: item.id, version: item.version, generation };
  }
  if (q.action === 'discardEntry') {
    requireValue(prior && q.confirm === true, 'Verwerfen bestätigen');
    requireValue(
      !(await c.query('SELECT FROM core_revisions WHERE document_id=$1', [prior.id])).rowCount,
      'Frühere Veröffentlichungen bleiben geschützt.'
    );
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
  const additions: Fields = {};
  for (const key of ['subtitle', 'eyebrow', 'description', 'sections']) {
    if (q.draft[key] !== undefined) additions[key] = q.draft[key];
  }
  checkDetails(additions);
  const data: Fields = {
    ...additions,
    typeId: type.id,
    delivery: releaseSchema(type.draft),
    typeVersion: type.version,
    title: name,
    attributes: q.draft.attributes ?? {}
  };
  const row = prior
    ? await change(c, prior, data)
    : await identity(c, 'object', randomUUID(), data, 1, 2, 'collection-entry');
  if (data.sections || prior?.draft.sections) await reindex(c, row);
  return { id: row.id, version: row.version };
}
