import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { db, transaction } from '../src/lib/server/db.ts';
import { change } from '../src/lib/server/records.ts';
import { prepare, reindex, state } from '../src/lib/server/publication.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const read = async (k: string) =>
  (await db.query('SELECT * FROM content_items WHERE source_key=$1', [k])).rows[0];
try {
  const before = await transaction(state);
  const page = await read('home');
  const version = await transaction(async (c) => {
    page.draft.sections.reverse();
    const next = await change(c, page, page.draft);
    await reindex(c, next);
    return next.version;
  });
  await assert.rejects(
    transaction((c) => prepare(c, [{ id: page.id, version }])),
    /Position 1/
  );
  const copy = resolve('../bergjohann-com-studio-test');
  const run = (mode: string) =>
    spawnSync(process.execPath, ['scripts/sections.ts', mode, copy, 'home'], {
      encoding: 'utf8',
      windowsHide: true
    });
  const plan = run('--plan');
  assert.equal(plan.status, 0);
  const report = JSON.parse(plan.stdout.trim().split('\n')[0]);
  assert.equal(report.status, 'conflict');
  assert.notDeepEqual(report.comparison.current.sections, report.comparison.source.sections);
  const again = run('--apply');
  assert.notEqual(again.status, 0);
  assert.match(again.stderr, /Konflikt/);
  const current = await read('home');
  assert.equal(current.version, version);
  assert.deepEqual(current.draft.sections, page.draft.sections);
  assert.deepEqual(await transaction(state), before);
  console.log('Protected slot, conflict, private draft and unchanged release OK');
} finally {
  await db.end();
}
