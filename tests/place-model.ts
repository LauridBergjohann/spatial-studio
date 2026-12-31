import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { owner } from './browser-owner.ts';
import { randomUUID } from 'node:crypto';
import { join, isAbsolute } from 'node:path';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, rollback } from '../src/lib/server/publication.ts';
import { trans, type Fields } from '../src/lib/content.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!,
  origin = process.env.ORIGIN!,
  shots = process.env.TEST_SHOTS;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const initial = await transaction(state);
const browser = await chromium.launch({
  args: [
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader'
  ],
  timeout: 180000
});
const { page: p, close } = await owner(browser);
p.setDefaultTimeout(105000);
const e = expect.configure({ timeout: 108000 });
const button = (name: string) => p.getByRole('button', { name, exact: true });
const errors: string[] = [];
p.on('pageerror', (err) => errors.push(err.message));
const shot = async (name: string) => {
  if (shots) {
    assert.ok(isAbsolute(shots));
    await p.screenshot({ path: join(shots, name + '.png') });
  }
};
const get = async (path = '/spatial') => (await p.request.get(path)).json();
const send = async (q: Fields, path = '/structure') => {
  const r = await p.request.post(path, { headers: { origin }, data: q, timeout: 180000 });
  const data = await r.json();
  assert.equal(r.status(), 200, q.action + ' ' + (data.message ?? ''));
  return data;
};
const read = async (path: string, status = 200) => {
  const r = await fetch(site + path, { redirect: 'manual' });
  assert.equal(r.status, status, path);
  return r;
};
const api = async (path: string) =>
  (await read('/api/pages' + path.slice(3) + '?lang=' + path.slice(1, 3))).json();
const publish = async (selection: Fields[]) => {
  const candidate = await send({ action: 'prepare', selection });
  assert.ok(candidate.changes.some((x: Fields) => x.impact?.length));
  await send({ action: 'activate', release: candidate.release });
  return candidate;
};
const restore = async () => {
  await transaction(async (c) => {
    const active = await state(c);
    if (active.release_id !== initial.release_id)
      await rollback(c, initial.release_id, active.generation);
  });
};
try {
  const before = await get();
  const scene = before.docs.find((d: Fields) => d.kind === 'scene' && d.draft.profile === 'models');
  assert.equal(before.proposals.length, 1);
  const id = before.proposals[0].id,
    key = before.proposals[0].entry.model;
  const grid = async () => (await read('/api/models?lang=de')).json();
  const original = await grid();
  assert.equal(original.models.length, 7);
  const poses = (s: Fields) =>
    Object.fromEntries(
      s.scene.placements.map((x: Fields) => [
        x.id,
        [x.position, x.rotation, x.scale, x.portrait, x.href]
      ])
    );
  const expected = poses(original);
  const proposal = original.scene.placements.find((x: Fields) => x.model === key);
  assert.ok(proposal.proposal && proposal.position && proposal.portrait?.position);
  await p.goto('/raeumlich?model=' + id, { waitUntil: 'domcontentloaded' });
  await e(button('Platzierung übernehmen')).toBeEnabled();
  await shot('Siebtes-Modell');
  await button('Platzierung übernehmen').click();
  await e(p.locator('.commands')).toContainText('Gespeichert');
  const pack = await get();
  const doc = pack.docs.find((x: Fields) => x.id === scene.id);
  const object = pack.docs.find((x: Fields) => x.draft.modelId === id);
  assert.ok(object);
  const held = doc.draft.placements.find((x: Fields) => x.objectId === object.id);
  assert.deepEqual(held.pose.position, proposal.position);
  doc.draft.placements.reverse();
  const change = await send(
    { action: 'save', edits: [{ id: scene.id, version: doc.version, draft: doc.draft }] },
    '/spatial'
  );
  const one = await publish([...change.saved, { id: object.id, version: object.version }]);
  const after = await grid();
  assert.deepEqual(poses(after), expected);
  const explicit = after.scene.placements.find((x: Fields) => x.model === key);
  assert.equal(explicit.proposal, undefined);
  assert.equal(explicit.object.title, original.models.find((m: Fields) => m.id === key).name);
  assert.equal(after.scene.placements[0].id, held.key);
  assert.equal((await get()).proposals.length, 0);
  const published = await transaction(state);
  assert.equal(one.release, published.release_id);
  console.log(
    'Seventh model adopted, draft title excluded, reverse placement order retained all poses and links'
  );
  await restore();
  assert.deepEqual(poses(await grid()), expected);
  await transaction(async (c) => rollback(c, one.release, (await state(c)).generation));
  assert.deepEqual(poses(await grid()), expected);
  assert.deepEqual(errors, []);
  console.log('Two spatial releases, both rollbacks and stable model poses passed');
} catch (err) {
  console.log(
    (await p.locator('[role=alert]').allTextContents()).join(' ').slice(0, 200),
    errors.slice(0, 3)
  );
  throw err;
} finally {
  await close();
  await browser.close();
  await db.end();
}
