import assert from 'node:assert/strict';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, prepare, activate, rollback } from '../src/lib/server/publication.ts';
import { identity, change, type Item } from '../src/lib/server/records.ts';
import { comparison } from '../src/lib/server/comparison.ts';
import { trans, type Fields } from '../src/lib/content.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const done = new Error('end rehearsal');
try {
  await transaction(async (c) => {
    const initial = await state(c);
    const items: Item[] = (
      await c.query(
        "SELECT * FROM content_items WHERE draft->>'domain'='model' ORDER BY (draft->>'rank')::bigint"
      )
    ).rows;
    assert.equal(items.length, 6);
    const [a, b] = items,
      series = items.find((m) => m.draft.seriesId)!.draft.seriesId;
    const title = trans('Auswahl', 'Selection');
    const page = await identity(c, 'page', 'query-demo', {
      title,
      description: title,
      template: 'standard',
      pageSpec: 1,
      position: { parentId: a.draft.position.parentId, slug: trans('auswahl', 'selection') },
      sections: [
        {
          type: 'cardGrid',
          id: 'cards',
          title,
          modelQuery: { name: 'series', seriesId: series, order: 'rank', limit: 2 },
          list: []
        }
      ]
    });
    const release = async (...docs: Item[]) => {
      const id = await prepare(
        c,
        docs.map((x) => ({ id: x.id, version: x.version }))
      );
      await activate(c, id);
      return id;
    };
    const pageFor = async (id: string) =>
      (
        await c.query(
          "select payload from release_outputs where release_id=$1 and document_id=$2 and locale='de'",
          [id, page.id]
        )
      ).rows[0].payload.sections[0];
    const before = await release(page),
      original = await pageFor(before);
    assert.equal(original.list.length, 2);
    const joined = await change(c, a, { ...a.draft, seriesId: series });
    const after = await release(joined);
    assert.equal((await pageFor(after)).list[0].id, a.source_key);
    const diff = await comparison(c, before, after);
    const entry = diff.changes.find((x: Fields) => x.id === page.id && x.lang === 'de') as Fields;
    assert.ok(
      entry.cards.some((x: Fields) => x.to === null) && entry.cards.some((x: Fields) => x.from === null)
    );
    const gone = await change(c, joined, a.draft);
    const reverted = await release(gone);
    assert.deepEqual(await pageFor(reverted), original);
    const seriesMembers = items.filter((m) => m.draft.seriesId === series);
    const removed = [];
    for (const m of seriesMembers) {
      const draft = { ...m.draft };
      delete draft.seriesId;
      removed.push(await change(c, m, draft));
    }
    const empty = await release(...removed);
    assert.equal((await pageFor(empty)).type, 'richText');
    await rollback(c, after, (await state(c)).generation);
    assert.equal((await pageFor((await state(c)).release_id)).list[0].id, a.source_key);
    await rollback(c, initial.release_id, (await state(c)).generation);
    console.log('Live series grid, added and removed membership, cutoff, empty state and exact return');
    throw done;
  });
} catch (e) {
  if (e !== done) throw e;
} finally {
  await db.end();
}
