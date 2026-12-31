// Restore the pre-import catalogue and run all schema migrations first.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { db, transaction, mediaDirectory } from '../src/lib/server/db.ts';
import { state } from '../src/lib/server/publication.ts';
import { change } from '../src/lib/server/records.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const run = (mode: string, token?: string) =>
  promisify(execFile)(
    process.execPath,
    [
      'scripts/collections.ts',
      mode,
      resolve('../bergjohann-com-studio-test'),
      ...(token ? [token] : [])
    ],
    { windowsHide: true }
  );
const rows = async () => (await db.query('SELECT count(*) n FROM domain_entries')).rows[0].n;
try {
  assert.equal(await rows(), '0');
  const current = await transaction(state);
  const files = (await readdir(mediaDirectory())).sort();
  const plan = JSON.parse((await run('--plan')).stdout);
  assert.equal(plan.status, 'new');
  const original = (
    await db.query(
      "SELECT * FROM content_items WHERE kind='catalog' AND draft->>'template'='model' ORDER BY id LIMIT 1"
    )
  ).rows[0];
  const pending = Promise.withResolvers<string>();
  let early = '';
  const edited = await transaction(async (c) => {
    const next = await change(c, original, {
      ...original.draft,
      title: { ...original.draft.title, de: 'Probe' }
    });
    // The competing import waits for the writer's existing row lock.
    void run('--prepare', plan.planHash).then(
      () => pending.resolve((early = 'unexpected success')),
      (e) => pending.resolve((early = e.stderr || e.message))
    );
    for (let i = 0; i < 600; i++) {
      if (early) throw Error('Import returned before locking: ' + early.slice(0, 360));
      const locks = await c.query(
        'SELECT FROM pg_locks WHERE NOT granted AND pg_backend_pid()=ANY(pg_blocking_pids(pid))'
      );
      if (locks.rowCount) return next;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw Error('Concurrent writer not observed');
  });
  assert.match(await pending.promise, /abweichender Entwurf/);
  const saved = (await db.query('SELECT * FROM content_items WHERE id=$1', [edited.id])).rows[0];
  assert.deepEqual(saved.draft, edited.draft);
  assert.equal(saved.version, edited.version);
  assert.equal(await rows(), '0');
  assert.deepEqual((await readdir(mediaDirectory())).sort(), files);
  assert.deepEqual(await transaction(state), current);
  console.log('Concurrent draft committed, stale plan rejected, no added files or items');
} finally {
  await db.end();
}
