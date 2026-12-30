import assert from 'node:assert/strict';
import { db, transaction } from '../src/lib/server/db.ts';
import { change } from '../src/lib/server/records.ts';
import { activate, prepare, rollback, state } from '../src/lib/server/publication.ts';
import type { Fields } from '../src/lib/content.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
try {
  const before = await transaction(state);
  const kits = (
    await db.query("SELECT * FROM content_items WHERE draft->>'domain'='kit' ORDER BY source_key")
  ).rows;
  assert.equal(kits.length, 6);
  const [kit, other] = kits;
  const invalid = async (mutate: (d: Fields) => void, reason: RegExp) =>
    assert.rejects(
      transaction(async (c) => {
        const d = structuredClone(kit.draft);
        mutate(d);
        const x = await change(c, kit, d);
        await prepare(c, [{ id: x.id, version: x.version }]);
        throw Error('Accepted invalid candidate');
      }),
      reason
    );
  await invalid((d) => (d.files.pdf = other.draft.files.pdf), /PDF-Version/);
  await invalid((d) => d.pages.pop(), /Vorschau/);
  await invalid((d) => (d.files.low.fileId = crypto.randomUUID()), /Datei/);
  await invalid((d) => (d.files.xml = other.draft.files.xml), /Exporte/);
  await invalid((d) => (d.files.csv = other.draft.files.csv), /Exporte/);
  const sql = (q: string, v: unknown[] = []) => db.query(q, v).then((r) => r.rows);
  assert.equal(
    (
      await sql('SELECT FROM delivery_images WHERE id=ANY($1)', [
        kits.map((k) => k.draft.files.inspection.fileId)
      ])
    ).length,
    0
  );
  assert.equal(
    (
      await sql('SELECT FROM delivery_images WHERE id=ANY($1)', [
        kits.flatMap((k) => ['pdf', 'csv', 'xml'].map((t) => k.draft.files[t].fileId))
      ])
    ).length,
    18
  );
  const m = (await sql("SELECT * FROM content_items WHERE draft->>'domain'='model' LIMIT 1"))[0];
  await assert.rejects(
    transaction(async (c) => {
      const release = await prepare(c, [{ id: m.id, version: m.version }]);
      await change(c, m, { ...m.draft, rank: 500 });
      await activate(c, release);
    }),
    /inzwischen/
  );
  await assert.rejects(
    transaction(async (c) => {
      await c.query('UPDATE assets SET blocked_at=now() WHERE id=$1', [kit.draft.files.low.fileId]);
      await rollback(c, before.release_id, before.generation);
      throw Error('Accepted blocked geometry');
    }),
    /gesperrt/
  );
  assert.deepEqual(await transaction(state), before);
  console.log(
    'Version binding, preview, geometry, exports, source privacy, stale selection and blocked rollback verified'
  );
} finally {
  await db.end();
}
