import assert from 'node:assert/strict';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, prepare, activate, rollback, reindex } from '../src/lib/server/publication.ts';
import { change } from '../src/lib/server/records.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const initial = await transaction(state);
try {
  const {
    rows: [post]
  } = await db.query("SELECT * FROM content_items WHERE kind='post' AND draft ? 'teaserFrom' LIMIT 1");
  const get = async (l: string) => {
    const r = await fetch(site + '/api/pages/' + post.draft.slugs[l] + '?lang=' + l);
    assert.equal(r.status, 200);
    return (await r.json()).article;
  };
  const before = await get('de'),
    en = await get('en');
  const label = 'Preview ' + initial.generation;
  const release = await transaction(async (c) => {
    const {
      rows: [p]
    } = await c.query("SELECT * FROM content_items WHERE source_key=$1 AND kind='catalog' FOR UPDATE", [
      post.draft.teaserFrom
    ]);
    assert.equal(p.draft.template, 'standard');
    p.draft.sections[0].video.label.de = label;
    const updated = await change(c, p, p.draft);
    await reindex(c, updated);
    return prepare(c, [{ id: p.id, version: updated.version }]);
  });
  assert.deepEqual(await get('de'), before);
  await transaction((c) => activate(c, release));
  const live = await get('de');
  assert.equal(live.teaser.label, label);
  assert.equal(live.teaser.poster, before.image.src);
  assert.equal(live.teaser.src, before.teaser.src);
  assert.equal(live.updatedAt, before.updatedAt);
  assert.deepEqual(await get('en'), en);
  await transaction(async (c) => rollback(c, initial.release_id, (await state(c)).generation));
  assert.deepEqual(await get('de'), before);
  console.log('Selected project hero and post image, independent translations and rollback verified');
} finally {
  await db.end();
}
