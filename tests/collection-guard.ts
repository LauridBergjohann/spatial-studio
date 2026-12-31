import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, prepare, activate, saveBlog } from '../src/lib/server/publication.ts';
import { writeDomain, catalogue } from '../src/lib/server/domain-edit.ts';
import { modelPreset } from '../src/lib/collection-types.ts';
import { parseDraft, trans, type Fields } from '../src/lib/content.ts';
import { freeze } from '../src/lib/server/records.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const initial = await transaction(state);
const generation = initial.generation;
const abort = Error('discard all');
const write = (q: Fields) => transaction((c) => writeDomain(c, { generation, ...q })) as Promise<Fields>;
const read = (id: string) =>
  transaction((c) => catalogue(c, new URLSearchParams({ id }))) as Promise<Fields>;
try {
  const sample = await write({ action: 'create', family: 'model' });
  const detail = await read(sample.id);
  assert.equal(detail.can_discard, true);
  const next = await write({
    ...sample,
    action: 'save',
    draft: { ...detail.draft, title: trans('Alpha', 'Alpha') }
  });
  const remove = { ...next, action: 'discard', confirm: true };
  await assert.rejects(write({ ...remove, version: sample.version }), /Versionskonflikt/);
  await assert.rejects(write({ ...remove, confirm: false }), /bestätigen/);
  await assert.rejects(write({ ...remove, generation: '0' }), /Versionskonflikt/);
  const {
    rows: [locked]
  } = await db.query(
    "SELECT id,version FROM content_items WHERE draft->>'domain'='model' AND kind='catalog' LIMIT 1"
  );
  await assert.rejects(write({ ...remove, ...locked }), /geschützte/);
  await assert.rejects(
    transaction(async (c) => {
      await freeze(c, (await c.query('SELECT * FROM content_items WHERE id=$1', [sample.id])).rows[0]);
      await writeDomain(c, { ...remove, generation });
    }),
    /geschützte/
  );
  await assert.rejects(
    transaction(async (c) => {
      await c.query(
        "INSERT INTO content_refs(source_id,source_version,locale,pointer,role,target_id) VALUES ($1,$2,'de','/test','link',$3)",
        [locked.id, locked.version, sample.id]
      );
      await writeDomain(c, { ...remove, generation });
    }),
    /geschützte/
  );
  await assert.rejects(
    transaction(async (c) => {
      await c.query('DELETE FROM domain_entries WHERE id=$1', [sample.id]);
    }),
    /Immutable registration/
  );
  await write(remove);
  assert.equal((await db.query('SELECT id FROM content_items WHERE id=$1', [sample.id])).rowCount, 0);
  assert.equal((await db.query('SELECT id FROM domain_entries WHERE id=$1', [sample.id])).rowCount, 0);
  console.log(
    'Privately saved draft removed, wrong version, no confirmation, release, references, revisions protected'
  );
  await assert.rejects(
    transaction(async (c) => {
      const field = { id: randomUUID(), name: 'Count', kind: 'number', choices: [], hidden: false };
      const preset = { ...modelPreset(), ageDefault: 12, ageLabel: 'Age', fields: [field] };
      const w = async (v: Fields) => (await writeDomain(c, { generation, ...v })) as Fields;
      await w({ action: 'type', version: 0, id: 'model', draft: preset });
      const sample = await w({ action: 'create', family: 'model' });
      const info = (await catalogue(c, new URLSearchParams({ id: sample.id }))) as Fields;
      assert.equal(info.draft.age, 12);
      const attrs = { [field.id]: 7 };
      await w({
        action: 'save',
        ...sample,
        draft: { ...info.draft, attributes: attrs },
        settingsVersion: 1
      });
      assert.deepEqual(
        ((await catalogue(c, new URLSearchParams({ id: sample.id }))) as Fields).draft.attributes,
        attrs
      );
      const custom = await w({
        action: 'type',
        version: 0,
        draft: { name: 'Example', fields: [field] }
      });
      const q = {
        action: 'entry',
        version: 0,
        typeId: custom.id,
        typeVersion: custom.version,
        draft: { title: trans('A', 'A'), attributes: attrs }
      };
      const x = await w(q);
      for (const item of [custom, x])
        await assert.rejects(prepare(c, [item as { id: string; version: number }]), /Redaktion/);
      await assert.rejects(
        w({ ...q, ...x, draft: { ...q.draft, attributes: { [field.id]: 'bad' } } }),
        /Zusatzfelder/
      );
      await assert.rejects(
        w({ action: 'type', ...custom, draft: { name: 'Changed', fields: [] } }),
        /ausblenden/
      );
      const rename = await w({
        action: 'type',
        ...custom,
        draft: { name: 'Changed', fields: [{ ...field, name: 'Value' }] }
      });
      await assert.rejects(w({ ...q, ...x }), /Versionskonflikt/);
      const items = (await catalogue(c, new URLSearchParams({ entries: custom.id }))) as Fields;
      assert.deepEqual(items.rows[0].draft.attributes, attrs);
      await w({ ...q, ...x, action: 'discardEntry', typeVersion: rename.version, confirm: true });
      throw abort;
    }),
    (e) => e === abort
  );
  console.log(
    'Independent types, model defaults, typed values, rename, stale schema, private entry discard'
  );
  await assert.rejects(
    transaction(async (c) => {
      const {
        rows: [post]
      } = await c.query(
        "SELECT * FROM content_items WHERE kind='post' AND draft ? 'teaserFrom' LIMIT 1"
      );
      const video = {
        provider: 'html5',
        label: trans('Film', 'Movie'),
        src: trans('https://example.invalid/de.mp4', 'https://example.invalid/en.mp4')
      };
      assert.throws(() => parseDraft({ ...post.draft, coverVideo: video }));
      const draft = parseDraft({ ...post.draft, teaserFrom: undefined, coverVideo: video });
      delete draft.teaserFrom;
      const update = async () => {
        const r = await c.query(
          'UPDATE documents SET draft=$1,version=version+1 WHERE id=$2 RETURNING version',
          [draft, draft.id]
        );
        const item = await saveBlog(c, draft, r.rows[0].version);
        const id = await prepare(c, [{ id: item.id, version: item.version }]);
        await activate(c, id);
        return (
          await c.query('SELECT locale,post FROM published_documents WHERE document_id=$1', [draft.id])
        ).rows;
      };
      const rows = await update();
      assert.equal(rows.length, 2);
      for (const row of rows)
        assert.equal(row.post.teaserVideo.src, video.src[row.locale as 'de' | 'en']);
      delete draft.coverVideo;
      for (const row of await update()) assert.equal(row.post.teaserVideo, undefined);
      throw abort;
    }),
    (e) => e === abort
  );
  assert.deepEqual(await transaction(state), initial);
  console.log('Different DE/EN title videos, image only, release and rollback');
} finally {
  await db.end();
}
