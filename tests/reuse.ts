import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { owner } from './browser-owner.ts';
import { db, transaction, mediaDirectory } from '../src/lib/server/db.ts';
import { state, prepare, activate, rollback } from '../src/lib/server/publication.ts';
import { change, type Item } from '../src/lib/server/records.ts';
import { comparison } from '../src/lib/server/comparison.ts';
import { trans, type Fields } from '../src/lib/content.ts';
import { mkdir, copyFile, constants } from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const initial = await transaction(state);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 120000
});
const { page, close } = await owner(browser);
const e = expect.configure({ timeout: 40000 });
const shots = process.env.TEST_SHOTS;
async function shot(name: string) {
  if (!shots) return;
  assert.ok(isAbsolute(shots));
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: join(shots, name + '.png') });
}
const get = async (path: string) => {
  const response = await fetch(site + path);
  assert.equal(response.status, 200, path);
  return response.json();
};
const restore = async (id: string) =>
  transaction(async (c) => rollback(c, id, (await state(c)).generation));
const publish = async (...docs: Item[]) =>
  transaction(async (c) => {
    const id = await prepare(
      c,
      docs.map((x) => ({ id: x.id, version: x.version }))
    );
    const diff = await comparison(c, (await state(c)).release_id, id);
    await activate(c, id);
    return { id, diff };
  });
const update = async (x: Item, fields: Fields) =>
  transaction((c) => change(c, x, { ...x.draft, ...fields }));
try {
  const items: Item[] = (
    await db.query(
      "SELECT * FROM content_items WHERE draft ? 'domain' ORDER BY (draft->>'rank')::bigint"
    )
  ).rows;
  const [a, b, m] = items.filter((x) => x.draft.domain === 'model');
  const group = items.find((x) => x.id === a.draft.collections[0].id)!;
  const credit = items.find((x) => x.id === a.draft.designerId)!;
  const kit = items.find((x) => x.id === a.draft.kitId)!;
  assert.equal(group.draft.refs.length, 7);
  const models = () =>
    Promise.all([a, b, m].map((x) => get('/api/models/' + x.source_key + '?lang=de')));
  const original = await models();
  const ids = (v: Fields) => v.collections[0].list.map((r: Fields) => r.id);
  assert.deepEqual(ids(original[0]), ids(original[1]));
  assert.deepEqual(ids(original[0]).slice(0, -1), ids(original[2]).slice(0, -1));
  assert.notEqual(ids(original[0]).at(-1), ids(original[2]).at(-1));
  await page.goto('/sammlungen?id=' + group.id);
  await e(page.getByLabel('Gemeinsame Einleitung')).toBeVisible();
  await shot('05-Verwendungen');
  const inbox = join(mediaDirectory() + '-inbox', 'comparison');
  await mkdir(inbox, { recursive: true });
  for (const [role, file] of Object.entries({
    pdf: 'guide.pdf',
    inspection: 'inspection.json',
    csv: 'parts.csv',
    xml: 'parts.xml',
    targets: 'targets.bin'
  })) {
    const key = (
      await db.query('SELECT storage_key FROM assets WHERE id=$1', [kit.draft.files[role].fileId])
    ).rows[0].storage_key;
    await copyFile(join(mediaDirectory(), key), join(inbox, file), constants.COPYFILE_EXCL);
  }
  await page.goto('/sammlungen?id=' + kit.id);
  await page.getByText('Vollständige Fassung austauschen').click();
  await page.getByText('Fassungen vergleichen').click();
  await e(page.getByText('Alle Positionen stimmen überein.')).toBeVisible();
  await page.getByText('Inventarvergleich').evaluate((x) => x.scrollIntoView({ block: 'center' }));
  await shot('06-Inventarvergleich');
  const draft = await update(b, { title: trans('Unveröffentlicht', 'Withheld') });
  const shared = await update(group, { introduction: trans('Für alle drei', 'For all three') });
  const designer = await update(credit, { title: trans('Team Blau', 'Blue team') });
  const changed = await update(a, { poster: b.draft.poster });
  assert.deepEqual(await models(), original);
  const first = await publish(shared);
  const after = await models();
  for (const [i, x] of [a, b, m].entries()) {
    assert.ok(
      first.diff.changes.some(
        (r: Fields) =>
          r.id === x.id &&
          r.lang === 'de' &&
          r.fields.some((f: Fields) => f.path.endsWith('/introduction'))
      )
    );
    assert.equal(after[i].collections[0].introduction, 'Für alle drei');
    assert.deepEqual(ids(after[i]), ids(original[i]));
    assert.equal(after[i].name, original[i].name);
    assert.equal(after[i].designer, original[i].designer);
  }
  const overridden = structuredClone(m.draft.collections);
  overridden[0].refs.reverse();
  await publish(await update(m, { collections: overridden }));
  const local = await models();
  assert.deepEqual(local.slice(0, 2), after.slice(0, 2));
  assert.deepEqual(ids(local[2]), ids(original[2]).reverse());
  const third = await publish(designer, changed);
  const final = await models();
  assert.equal(final[0].designer, 'Team Blau');
  assert.equal(final[0].image, original[1].image);
  assert.equal(final[1].name, original[1].name);
  assert.ok(!JSON.stringify(final).includes(draft.draft.title.de));
  console.log('Shared collection, one local override, designer and poster, independent draft');

  const check = async () => {
    const v = await get('/api/models/' + a.source_key + '?lang=de');
    assert.ok(
      [original[0], final[0]].some((x) => JSON.stringify(v) === JSON.stringify(x)),
      'Mixed generation'
    );
  };
  const probe = async (target: string) => {
    let seen = 0,
      done = false;
    const writes = restore(target).finally(() => {
      done = true;
    });
    do {
      await check();
      seen++;
      await new Promise((r) => setTimeout(r, 150));
    } while (!done);
    await writes;
    await check();
    return seen;
  };
  console.log(
    'Concurrent reads during switches',
    await probe(initial.release_id),
    await probe(third.id)
  );
  await restore(initial.release_id);
  assert.deepEqual(await models(), original);
  const previous = (
    await db.query('SELECT release_id FROM activations WHERE generation=$1', [
      Number(initial.generation) - 1
    ])
  ).rows[0].release_id;
  await restore(previous);
  try {
    for (const lang of ['de', 'en']) {
      const g = await get('/api/models?lang=' + lang);
      assert.equal(g.list.length, 6);
      for (const card of g.models) {
        const detail = await get('/api/models/' + card.id + '?lang=' + lang);
        assert.ok(detail.inventory.startsWith('/assets/'));
        assert.equal((await fetch(site + card.href)).status, 200);
      }
    }
    console.log('Compatible earlier release in both languages');
  } finally {
    await restore(initial.release_id);
  }
  assert.deepEqual(await models(), original);
} finally {
  await close();
  await browser.close();
  await db.end();
}
