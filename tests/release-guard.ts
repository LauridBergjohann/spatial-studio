import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rename, unlink, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { db, transaction, mediaDirectory } from '../src/lib/server/db.ts';
import { state, prepare, activate, rollback, preview, members } from '../src/lib/server/publication.ts';
import { ingestScenes } from '../src/lib/server/stage-source.ts';
import { writeRoom } from '../src/lib/server/space-editor.ts';
import { comparison } from '../src/lib/server/comparison.ts';
import { verifyBytes } from '../src/lib/server/media.ts';
import type { Fields } from '../src/lib/content.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const initial = await transaction(state);
const discard = Error('discard');
try {
  const folder = await mkdtemp(join(tmpdir(), 'spatial-check-'));
  const pack = join(folder, 'plan.json'),
    path = join(folder, 'assets'),
    missing = join(path, 'synthetic.glb');
  await import('node:fs/promises').then((fs) => fs.mkdir(path));
  try {
    await writeFile(
      pack,
      JSON.stringify({
        version: 1,
        files: { '/assets/synthetic.glb': '0'.repeat(64) },
        scenes: { de: {}, en: {} },
        pairs: [],
        windows: [],
        portal: null
      })
    );
    await writeFile(missing, 'invalid');
    await assert.rejects(
      transaction((c) => ingestScenes(c, pack, folder)),
      /Prüfsumme/
    );
    await assert.rejects(
      transaction((c) => ingestScenes(c, pack, folder, '0'.repeat(64))),
      /Plan veraltet/
    );
  } finally {
    await unlink(missing);
    await unlink(pack);
    await rmdir(path);
    await rmdir(folder);
  }
  const docs = await transaction((c) => members(c, initial.release_id));
  const object = docs.find((d) => d.draft.spatial === 'object' && d.source_key === 'vw-t3-california')!;
  const home = docs.find((d) => d.draft.spatial === 'scene' && d.source_key === 'home')!;
  const first = await transaction(
    async (c) => (await c.query('SELECT * FROM content_items WHERE id=$1', [home.id])).rows[0]
  );
  const scene = { ...first.draft, title: { de: 'Titeltest', en: 'Title test' } };
  const trial = async (conflict: boolean) =>
    transaction(async (c) => {
      const q = await writeRoom(c, {
        action: 'save',
        edits: [{ id: first.id, version: first.version, draft: scene }]
      });
      const candidate = await prepare(c, q.saved);
      const diff = await comparison(c, initial.release_id, candidate);
      assert.ok(diff.changes.some((x: Fields) => x.id === scene.pageId && x.impact?.length));
      assert.ok(!diff.selection.some((x) => x.id === object.id));
      if (conflict) {
        const shared = (await c.query('SELECT * FROM content_items WHERE id=$1', [object.id])).rows[0];
        await writeRoom(c, {
          action: 'save',
          edits: [
            {
              id: object.id,
              version: shared.version,
              draft: { ...shared.draft, name: { de: 'Zurückhalten', en: 'Unpublished' } }
            }
          ]
        });
        const frozen = await preview(c, candidate);
        assert.ok(!JSON.stringify(frozen).includes('Unpublished'));
        await activate(c, candidate);
        throw Error('conflict missed');
      }
      const file = (
        await c.query('SELECT * FROM assets WHERE id=$1', [
          docs.find((x) => x.draft.spatial === 'resource' && x.draft.role === 'geometry')!.draft.fileId
        ])
      ).rows[0];
      const filePath = await verifyBytes(file),
        held = join(mediaDirectory(), randomUUID());
      await rename(filePath, held);
      try {
        await assert.rejects(activate(c, candidate), /Datei fehlt/);
      } finally {
        await rename(held, filePath);
        await verifyBytes(file);
      }
      throw discard;
    });
  await assert.rejects(trial(true), /Abhängigkeit inzwischen verändert/);
  await assert.rejects(trial(false), (e) => e === discard);
  assert.deepEqual(await transaction(state), initial);
  const prior = (
    await db.query(
      "SELECT a.release_id FROM activations a WHERE NOT EXISTS (SELECT FROM release_members m WHERE m.release_id=a.release_id AND kind='scene') ORDER BY generation DESC LIMIT 1"
    )
  ).rows[0].release_id;
  const versions = async () =>
    (await db.query('SELECT id,version,md5(draft::text) fingerprint FROM content_items ORDER BY id'))
      .rows;
  const working = await versions();
  await transaction((c) => rollback(c, prior, initial.generation));
  assert.deepEqual(working, await versions());
  const site = process.env.WEBSITE_ORIGIN!;
  const read = async () => {
    const r = await fetch(site + '/api/pages?lang=de');
    assert.equal(r.status, 200);
    return r.json();
  };
  const old = await read();
  assert.equal(old.spatial, undefined);
  await transaction(async (c) => rollback(c, initial.release_id, (await state(c)).generation));
  const back = await read();
  assert.equal(back.spatial.scene.placements.length, 11);
  assert.equal(back.slug, old.slug);
  assert.equal(back.sharePath, old.sharePath);
  assert.deepEqual(working, await versions());
  console.log(
    'Invalid import, stale dependency, missing geometry, immutable preview, legacy rollback and return with all drafts preserved'
  );
} finally {
  await transaction(async (c) => {
    const s = await state(c);
    if (s.release_id !== initial.release_id) await rollback(c, initial.release_id, s.generation);
  });
  await db.end();
}
