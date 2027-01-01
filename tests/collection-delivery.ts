import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { db, reader, transaction } from '../src/lib/server/db.ts';
import { state, rollback } from '../src/lib/server/publication.ts';
import { writeDomain } from '../src/lib/server/domain-edit.ts';
import { collections } from '../src/lib/server/collection-delivery.ts';
import { type Fields, trans } from '../src/lib/content.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const initial = await transaction(state);
const write = (q: Fields) => transaction((c) => writeDomain(c, q)) as Promise<Fields>;
const read = (lang: string, type?: string, id?: string) =>
  collections(new URL('http://localhost/?locale=' + lang), type, id);
try {
  const fields = ['text', 'translated', 'number', 'choice', 'toggle', 'text'].map((kind, i) => ({
    kind,
    name: 'F' + i,
    id: randomUUID(),
    hidden: false,
    choices: kind === 'choice' ? ['A', 'B'] : []
  }));
  const draft = { name: 'Trial ' + randomUUID(), fields };
  const type = await write({ action: 'type', version: 0, draft });
  const values = ['example', trans('Licht', 'Light'), 0, 'B', false, 'PRIVATE'];
  const entry = {
    title: trans('Szene', 'Scene'),
    subtitle: trans('Beispiel', 'Example'),
    eyebrow: trans('Test', 'Trial'),
    description: trans('Text', 'Copy'),
    sections: [
      {
        type: 'heading',
        id: 'intro',
        title: trans('Start', 'Start'),
        headline: trans('Überblick', 'Overview')
      }
    ],
    attributes: Object.fromEntries(fields.map((f, i) => [f.id, values[i]]))
  };
  const base = { action: 'entry', version: 0, draft: entry, typeId: type.id, typeVersion: type.version };
  await assert.rejects(
    write({ ...base, draft: { ...entry, sections: [...entry.sections, ...entry.sections] } })
  );
  const first = await write(base);
  const second = await write(base);
  assert.equal((await read('de', type.id)).status, 404);
  fields[5].hidden = true;
  const next = await write({ action: 'type', ...type, draft });
  const send = {
    ...base,
    ...first,
    confirm: true,
    generation: initial.generation,
    action: 'publishEntry'
  };
  await assert.rejects(write(send), /Versionskonflikt/);
  send.typeVersion = next.version;
  await assert.rejects(write({ ...send, confirm: false }), /bestätigen/);
  await assert.rejects(write({ ...send, version: 0 }), /Versionskonflikt/);
  const active = await write(send);
  const published = await transaction(state);
  const a = await (await read('de', type.id, first.id)).json();
  assert.equal(a.entry.version, active.version);
  assert.equal(a.entry.title, 'Szene');
  assert.equal(a.entry.subtitle, 'Beispiel');
  assert.equal(a.entry.sections[0].headline, 'Überblick');
  assert.equal(
    (await (await read('en', type.id, first.id)).json()).entry.sections[0].headline,
    'Overview'
  );
  assert.deepEqual(
    a.entry.fields.map((f: Fields) => f.value),
    ['example', 'Licht', 0, 'B', false]
  );
  assert.ok(!JSON.stringify(a).includes('PRIVATE'));
  assert.equal((await (await read('en', type.id)).json()).entries[0].fields[1].value, 'Light');
  assert.equal((await read('en', type.id, second.id)).status, 404);
  assert.equal((await read('fr')).status, 400);
  assert.equal((await read('de', 'bad')).status, 400);
  assert.equal(
    (await (await read('de')).json()).collections.find((x: Fields) => x.id === type.id).count,
    1
  );
  await assert.rejects(reader.query('SELECT * FROM content_items'), { code: '42501' });
  console.log(
    'Both locales, all five field types including zero and false, hidden field, unselected sibling, reader limits'
  );
  const saved = await write({
    ...base,
    ...active,
    typeVersion: next.version,
    draft: { ...entry, title: trans('Später', 'Later') }
  });
  assert.deepEqual(await (await read('de', type.id, first.id)).json(), a);
  await assert.rejects(write({ ...send, ...saved, action: 'discardEntry' }), /geschützt/);
  await assert.rejects(write({ ...send, ...saved, generation: initial.generation }), /Versionskonflikt/);
  const off = await write({ ...send, ...saved, generation: active.generation, action: 'withdrawEntry' });
  assert.equal((await read('de', type.id, first.id)).status, 404);
  await transaction((c) => rollback(c, published.release_id, off.generation));
  assert.deepEqual((await (await read('de', type.id, first.id)).json()).entry, a.entry);
  console.log('Draft isolation, stale generation, protected history, withdrawal and immutable rollback');
} finally {
  await transaction(async (c) => {
    const current = await state(c);
    if (current.release_id !== initial.release_id)
      await rollback(c, initial.release_id, current.generation);
  });
  await reader.end();
  await db.end();
}
