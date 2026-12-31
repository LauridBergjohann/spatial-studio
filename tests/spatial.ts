import assert from 'node:assert/strict';
import { db, reader, transaction } from '../src/lib/server/db.ts';
import { published } from '../src/lib/server/frame.ts';
import { state, prepare, activate, rollback, preview, reindex } from '../src/lib/server/publication.ts';
import { change, type Item } from '../src/lib/server/records.ts';
import type { Fields } from '../src/lib/content.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const initial = await transaction(state);
const content = async (path: string) => ((await published('de', path)) as Fields).content;
const selected = async () => [
  (await content('')).spatial?.scene,
  (await content('werkstatt')).spatial?.scene
];
const pick = (s: Fields) => s.placements.find((p: Fields) => p.object.id === 'vw-t3-california');
const read = async (kind: string, key: string): Promise<Item> =>
  (
    await db.query('SELECT * FROM content_items WHERE origin=$1 AND source_key=$2', [
      'spatial:' + kind,
      key
    ])
  ).rows[0];
const back = async (id: string) =>
  transaction(async (c) => rollback(c, id, (await state(c)).generation));
const request = async (d: Item) => {
  return transaction(async (c) => {
    const item = await change(c, d, d.draft);
    await reindex(c, item);
    return prepare(c, [{ id: d.id, version: item.version }]);
  });
};
try {
  const id = (await db.query('SELECT release_id FROM spatial_import')).rows[0].release_id;
  const candidate = await transaction((c) => preview(c, id));
  const views = candidate.outputs.filter((o) => o.payload.spatial && o.locale === 'de');
  assert.ok(views.length === 2 || views.length === 5);
  const left = views.find((x) => x.payload.id === 'home').payload.spatial,
    right = views.find((x) => x.payload.id === 'workbench').payload.spatial;
  assert.equal(
    left.scene.placements.find((p: Fields) => p.id === 'california').object.id,
    'vw-t3-california'
  );
  for (const [a, b] of [
    [left, right],
    [right, left]
  ]) {
    assert.ok(
      a.rules.some(
        (r: Fields) =>
          r.profile === 'scene' && r.href === b.scene.href && r.shared.includes('vw-t3-california')
      )
    );
    assert.deepEqual(pick(a.scene).object.geometry.low, pick(b.scene).object.geometry.high);
    assert.ok(a.scene.portraitCamera.fov > 0 && a.scene.camera.fov > 0);
  }
  assert.deepEqual(await selected(), [undefined, undefined]);
  const path = pick(left.scene).object.geometry.low.url;
  const media = async () =>
    (await db.query('select 1 from delivery_images where id=$1', [path.split('/').pop()])).rowCount;
  assert.equal(await media(), 0);
  await transaction((c) => activate(c, id));
  assert.equal(await media(), 1);
  const [home, garage] = await selected();
  assert.deepEqual([home, garage], [left.scene, right.scene]);
  const draft = await read('scene', home.id),
    p = draft.draft.placements.find((x: Fields) => x.key === 'california');
  assert.equal(
    p.objectId,
    (await read('scene', garage.id)).draft.placements.find((x: Fields) => x.key === 'vw-t3-california')
      .objectId
  );
  p.pose.position[0] += 0.09;
  p.pose.portrait = { position: [0.2, 0.12, 0.48] };
  draft.draft.camera.position[1] += 0.17;
  const moved = await request(draft);
  assert.deepEqual(await selected(), [home, garage]);
  await transaction((c) => activate(c, moved));
  const [reframed, unchanged] = await selected();
  assert.deepEqual(unchanged, garage);
  assert.deepEqual(reframed.camera, draft.draft.camera);
  assert.deepEqual(pick(reframed).portrait, p.pose.portrait);
  assert.equal(pick(reframed).position[0], pick(home).position[0] + 0.09);
  const common = await read('object', 'vw-t3-california');
  common.draft.name = { de: 'Testbus', en: 'Bus' };
  const edit = await request(common);
  await transaction((c) => activate(c, edit));
  for (const row of await selected()) assert.equal(pick(row).object.title, 'Testbus');
  await back(id);
  assert.deepEqual(await selected(), [home, garage]);
  await back(initial.release_id);
  assert.deepEqual(await selected(), [undefined, undefined]);
  assert.equal((await read('object', 'vw-t3-california')).draft.name.de, 'Testbus');
  assert.equal(await media(), 1);
  console.log(
    'Same vehicle, two placements, bidirectional scene rules, cameras, draft and media protection, preview, publication and both rollbacks'
  );
} finally {
  await db.end();
  await reader.end();
}
