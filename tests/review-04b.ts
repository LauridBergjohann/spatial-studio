// Regression tests for 04162f3. Run only on a fresh instance via scripts/isolated.ts.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { db, reader, transaction, checkConfig, database, verifyTarget } from '../src/lib/server/db.ts';
import { trans, type Draft } from '../src/lib/content.ts';
import { activate, prepare, reindex, saveBlog } from '../src/lib/server/publication.ts';
import { canonicalLinks, draftLookup, identity, type Client } from '../src/lib/server/records.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'test');
assert.match(database, /^studio_test_[a-f0-9]{12}$/);
checkConfig();
const sql = async (q: string, values: unknown[] = []) => (await db.query(q, values)).rows;
const migration = resolve('scripts/migrate.ts');
const fresh = await db.connect();
try {
  await verifyTarget(fresh);
  assert.equal(
    (await fresh.query("SELECT to_regclass('documents') t")).rows[0].t,
    null,
    'The regression suite requires an empty disposable test database.'
  );
} finally {
  fresh.release();
}
try {
  execFileSync(process.execPath, [migration]);
  execFileSync(process.execPath, ['scripts/import.ts']);
  const demo = (await sql("SELECT * FROM documents WHERE id='blog-demo'"))[0];
  const sample: Draft = demo.draft;
  const postId = (await sql("SELECT id FROM content_items WHERE source_key='blog-demo'"))[0].id;

  await test('R1 · rebuilding the index preserves two iX links per language', async () => {
    const anchor = 'publication-ix-2013-08-leap-motion';
    const target = await transaction((c) =>
      identity(c, 'page', 'publications', {
        title: trans('Veröffentlichungen', 'Publications'),
        position: { slug: trans('schriften', 'papers') },
        sections: [
          { type: 'grid', id: 'grid', blocks: [{ sections: [{ type: 'publication', id: anchor }] }] }
        ]
      })
    );
    const href = { type: 'internal', targetId: target.id, anchor };
    const source = await transaction((c) =>
      identity(c, 'page', 'career', {
        title: trans('Werdegang', 'Career'),
        position: { slug: trans('weg', 'career') },
        sections: [
          { id: 'text', type: 'richText', blocks: [{ text: [{ type: 'link', text: 'iX', href }] }] },
          { id: 'jobs', type: 'timeline', categories: [{ events: [{ action: { href } }] }] }
        ]
      })
    );
    await transaction(async (c) => {
      const candidate = await prepare(
        c,
        [target, source].map(({ id, version }) => ({ id, version }))
      );
      await activate(c, candidate);
    });
    const read = () =>
      sql(
        'SELECT locale,pointer,revision_id,target_id,anchor,issue FROM content_refs WHERE source_id=$1 AND revision_id IS NOT NULL ORDER BY locale,pointer',
        [source.id]
      );
    const before = await read();
    assert.equal(before.length, 4);
    assert.ok(before.every((e) => e.target_id === target.id && !e.issue));
    await transaction((c) => reindex(c));
    assert.deepEqual(await read(), before);
  });

  await test('R2 · two drafts with the same path cannot silently choose a target', async () => {
    const href = '/de/blog/doppel';
    const add = async (c: Client, id: string) => {
      const draft = { ...sample, id, slugs: trans('blog/doppel', 'blog/duplicate') };
      await c.query('INSERT INTO documents(id,draft) VALUES($1,$2)', [id, draft]);
      return saveBlog(c, draft, 1);
    };
    await transaction(async (c) => {
      const a = await add(c, 'blog-review-one');
      const b = await add(c, 'blog-review-two');
      const resolveDraft = async () => canonicalLinks({ href }, postId, await draftLookup(c)).href;
      const result = await resolveDraft();
      // The ambiguous input remains unresolved for an explicit editorial choice.
      assert.equal(result?.targetId, undefined);
      assert.equal(result, href);
      const explicit = { type: 'internal', targetId: b.id };
      const chosen = canonicalLinks({ href: explicit }, postId, await draftLookup(c));
      assert.equal(chosen.href.targetId, b.id);
      assert.notEqual(a.id, b.id);
    });
  });

  await test('R3 · withdrawing and republishing the same revision keeps updatedAt', async () => {
    const publish = (version: number, remove = false) =>
      transaction(async (c) => {
        const candidate = await prepare(c, [{ id: postId, version, remove }]);
        await activate(c, candidate);
      });
    const visible = async () =>
      (
        await reader.query(
          "SELECT post FROM delivery_articles WHERE post->>'id'='blog-demo' ORDER BY locale"
        )
      ).rows.map((r) => r.post);
    await publish(demo.version);
    const changed = { ...sample, title: trans('Geänderter Titel', 'Changed title') };
    const v = demo.version + 1;
    await transaction(async (c) => {
      await c.query('UPDATE documents SET draft=$1,version=$2 WHERE id=$3', [changed, v, sample.id]);
      await saveBlog(c, changed, v);
    });
    await publish(v);
    const before = await visible();
    assert.equal(before.length, 2);
    assert.ok(before.every((p) => p.updatedAt));
    await publish(v, true);
    assert.deepEqual(await visible(), []);
    await publish(v);
    const after = await visible();
    assert.deepEqual(
      after.map((p) => p.sharePath),
      before.map((p) => p.sharePath)
    );
    assert.deepEqual(
      after.map((p) => p.updatedAt),
      before.map((p) => p.updatedAt)
    );
  });

  await test('R4 · migrations after 005 run once on a fully upgraded database', async () => {
    const tmp = mkdtempSync(resolve(tmpdir(), 'studio-migrations-'));
    try {
      const fixture = resolve(tmp, 'migrations');
      cpSync('migrations', fixture, { recursive: true });
      const latest = Math.max(...readdirSync(fixture).map((f) => Number(f.match(/^\d+/)?.[0] ?? 0)));
      const next = String(latest + 1).padStart(3, '0') + '_review_marker.sql';
      writeFileSync(resolve(fixture, next), 'CREATE TABLE review_marker(v int);');
      for (let i = 0; i < 2; i++)
        execFileSync(process.execPath, [migration], {
          cwd: tmp,
          env: { ...process.env, STUDIO_MEDIA_ROOT: resolve(tmp, '.local', database) }
        });
      assert.equal((await sql('SELECT name FROM migrations WHERE name=$1', [next])).length, 1);
      assert.ok((await sql("SELECT to_regclass('review_marker') t"))[0].t);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
} finally {
  await Promise.all([db.end(), reader.end()]);
}
