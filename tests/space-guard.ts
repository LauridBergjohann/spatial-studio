import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { db, transaction } from '../src/lib/server/db.ts';
import { room, writeRoom } from '../src/lib/server/space-editor.ts';
import { prepare, preview, state } from '../src/lib/server/publication.ts';
import { overlap } from '../src/lib/spatial.ts';
import type { Fields } from '../src/lib/content.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const pack = (await transaction((c) => room(c, new URLSearchParams()))) as Fields;
const source = pack.docs.find((x: Fields) => x.draft.key === 'home' && x.kind === 'scene');
const scene = source.draft;
const discard = Error('discard');
const probe = async (fn: (v: Fields) => void, match?: RegExp) => {
  const draft = structuredClone(scene);
  fn(draft);
  await assert.rejects(
    transaction(async (c) => {
      const r = await writeRoom(c, {
        action: 'save',
        edits: [{ id: source.id, version: source.version, draft }]
      });
      const release = await prepare(c, r.saved);
      const outputs = (await preview(c, release)).outputs;
      const view = outputs.find((x) => x.document_id === draft.pageId && x.locale === 'de')!.payload
        .spatial;
      assert.equal(view.scene.placements.length, 12);
      const x = view.scene.placements.at(-1),
        old = view.scene.placements.find((p: Fields) => p.id === 'california');
      assert.equal(x.object.id, old.object.id);
      assert.notEqual(x.id, old.id);
      assert.notEqual(x.href, old.href);
      assert.deepEqual(x.rotation, old.rotation);
      assert.ok(overlap(draft).length);
      throw discard;
    }),
    match ?? ((e: unknown) => e === discard)
  );
};
try {
  const before = await transaction(state);
  await probe((d) => (d.camera.target = d.camera.position), /Kamera/);
  await probe((d) => (d.camera.fov = Infinity), /fov/);
  await probe((d) => d.placements.push(d.placements[0]), /Doppelte/);
  await probe(
    (d) => d.placements.push({ key: randomUUID(), objectId: source.id, pose: { position: [1, 0, 1] } }),
    /object/
  );
  await probe((d) => (d.placements[0].target = { type: 'internal', targetId: source.id }), /Ziel/);
  await probe((d) => (d.surfaces[0].target.material = 'absent'), /Geschützte/);
  await probe((d) => d.transitions.push({ ...d.transitions[0], key: randomUUID() }), /Widerspr/);
  await probe(
    (d) => (d.transitions.find((r: Fields) => r.profile === 'scene').shared = ['absent']),
    /Gemeinsames/
  );
  await probe((d) => (d.settings.environment.hdr = { assetId: source.id }), /Geschützte/);
  await probe((d) => {
    const bus = d.placements.find((p: Fields) => p.key === 'california');
    d.placements.push({
      key: randomUUID(),
      objectId: bus.objectId,
      pose: structuredClone(bus.pose),
      target: {
        type: 'internal',
        targetId: d.transitions.find((r: Fields) => r.profile === 'blog').target.targetId,
        query: [
          ['tag', 'a'],
          ['tag', 'b']
        ]
      }
    });
  });
  await assert.rejects(
    transaction(async (c) => {
      const r = await writeRoom(c, {
        action: 'object',
        geometry: pack.docs.find((x: Fields) => x.draft.role === 'geometry').id,
        title: 'Synthetic'
      });
      assert.ok(r.id);
      const x = await writeRoom(c, {
        action: 'save',
        edits: [
          {
            id: source.id,
            version: source.version,
            draft: { ...scene, title: { de: 'Probe', en: 'Check' } }
          }
        ]
      });
      assert.equal(x.saved[0].version, source.version + 1);
      await writeRoom(c, {
        action: 'save',
        edits: [{ id: source.id, version: source.version, draft: scene }]
      });
    }),
    /Versionskonflikt/
  );
  assert.deepEqual(await transaction(state), before);
  console.log(
    'Spatial constraints, conflicts, overlap warning and independent duplicate targets passed'
  );
} finally {
  await db.end();
}
