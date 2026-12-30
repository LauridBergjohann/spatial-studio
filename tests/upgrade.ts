import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { readFileSync, readdirSync, cpSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { db, reader, transaction, checkConfig } from '../src/lib/server/db.ts';
import { prepare, activate, saveBlog } from '../src/lib/server/publication.ts';
import { postOutput } from '../src/lib/server/posts.ts';
import { storeImage } from '../src/lib/server/media.ts';
import { locales, privateUrl, trans } from '../src/lib/content.ts';
import sharp from 'sharp';

assert.equal(process.env.STUDIO_INSTANCE, 'test');
checkConfig();
const sql = async (q: string, args: unknown[] = []) => (await db.query(q, args)).rows;
const run = (file: string, args: string[], interrupt = '') =>
  execFileSync(process.execPath, ['scripts/' + file + '.ts', ...args], {
    env: { ...process.env, STUDIO_INTERRUPT: interrupt },
    stdio: 'pipe',
    windowsHide: true,
    encoding: 'utf8'
  });
const transfer = (phase: string, stop = '') => run('transfer', [phase, '-'], stop);
const snapshot = async () =>
  Promise.all(
    [
      'assets',
      'content_items',
      'core_revisions',
      'release_members',
      'release_files',
      'release_claims',
      'route_claims',
      'activations',
      'active_release',
      'published_documents',
      'takeovers'
    ].map((t) => sql('SELECT to_jsonb(t)::text AS v FROM ' + t + ' t ORDER BY 1'))
  );
try {
  await sql('CREATE TABLE migrations(name text PRIMARY KEY)');
  for (const f of ['001_studio.sql', '002_auth.sql', '003_blog.sql']) {
    await db.query(readFileSync('migrations/' + f, 'utf8'));
    await sql('INSERT INTO migrations VALUES($1)', [f]);
  }
  const buf = await sharp({ create: { width: 24, height: 18, channels: 3, background: '#369' } })
    .png()
    .toBuffer();
  const img = await transaction((c) => storeImage(buf, 'fixture.png', c));
  await sql('UPDATE assets SET released_at=now()');
  const stored = (await sql('SELECT * FROM assets'))[0];
  const historical = '2023-08-03T02:00:00Z';
  for (const key of ['b', 'a']) {
    const id = 'blog-sample-' + key,
      slug = 'blog/sample-' + key;
    const draft = {
      id,
      title: trans('Artikel ' + key, 'Article ' + key),
      description: trans('Kurz', 'Short'),
      publishedAt: '2023-08-01T04:00:00Z',
      image: { src: privateUrl(img.id), alt: trans('Blau', 'Blue') },
      tags: [],
      projectIds: [],
      slugs: trans(slug, slug),
      sections: [
        {
          id: 'sample',
          type: 'richText',
          title: trans('Text', 'Text'),
          blocks: [{ type: 'paragraph', text: trans('Früh', 'Early') }]
        }
      ]
    };
    const newer =
      key === 'a' ? { ...draft, title: trans('Geheim', 'Private'), unknown: { v: 123 } } : draft;
    await sql('INSERT INTO documents(id,draft,version,released_version) VALUES($1,$2,$3,1)', [
      id,
      newer,
      key === 'a' ? 5 : 1
    ]);
    const rev = (
      await sql(
        'INSERT INTO document_revisions(document_id,snapshot,version) VALUES($1,$2,1) RETURNING id',
        [id, draft]
      )
    )[0];
    for (const l of locales) {
      const output = postOutput(draft, l, new Map([[img.id, stored]]), []);
      await sql('INSERT INTO published_documents VALUES($1,$2,$3,$4,$5,$6,$7)', [
        id,
        l,
        slug,
        rev.id,
        output.date,
        { ...output.payload, updatedAt: historical },
        output.search
      ]);
    }
  }
  const before = await sql('SELECT * FROM document_revisions ORDER BY id');
  assert.throws(() => run('migrate', []), /expand/);
  const hash = JSON.parse(transfer('plan')).hash;
  run('migrate', ['--expand']);
  assert.equal(JSON.parse(transfer('plan')).hash, hash);
  assert.throws(() => transfer('map', 'media'), /interrupt: media/);
  const mapped = await snapshot();
  transfer('map');
  assert.deepEqual(await snapshot(), mapped);
  assert.throws(() => transfer('prepare', 'members'), /interrupt: members/);
  assert.deepEqual(await snapshot(), mapped);
  transfer('prepare');
  assert.throws(() => transfer('switch'), /Validierung fehlt/);
  transfer('verify');
  const scratch = mkdtempSync(resolve(tmpdir(), 'studio-order-'));
  const dir = resolve(scratch, 'migrations');
  cpSync('migrations', dir, { recursive: true });
  const base = readdirSync(dir).filter((x) => x.endsWith('.sql')).length;
  const marker = (n: number) => resolve(dir, String(base + n).padStart(3, '0') + '_order.sql');
  writeFileSync(
    marker(1),
    'CREATE TABLE migration_order(n int); INSERT INTO migration_order VALUES (1);'
  );
  writeFileSync(marker(2), 'INSERT INTO migration_order VALUES (2); SELECT 1/0;');
  const next = () =>
    promisify(execFile)(process.execPath, [resolve('scripts/migrate.ts')], {
      cwd: scratch,
      env: {
        ...process.env,
        STUDIO_MEDIA_ROOT: resolve(scratch, '.local', process.env.STUDIO_DATABASE!)
      }
    });
  await next();
  assert.equal((await sql('SELECT * FROM migrations')).length, 4);
  const verified = await snapshot();
  assert.throws(() => transfer('switch', 'commit'), /interrupt: commit/);
  assert.deepEqual(await snapshot(), verified);
  transfer('switch');
  try {
    await assert.rejects(next(), /division by zero/);
    assert.equal((await sql("SELECT to_regclass('migration_order') t"))[0].t, null);
    assert.equal((await sql('SELECT * FROM migrations')).length, 5);
    writeFileSync(marker(2), 'INSERT INTO migration_order VALUES (2)');
    await Promise.all([next(), next()]);
    await next();
    assert.deepEqual(await sql('SELECT * FROM migration_order ORDER BY n'), [{ n: 1 }, { n: 2 }]);
    assert.equal((await sql('SELECT * FROM migrations')).length, base + 2);
    console.log('R4 gated handoff, SQL rollback, retry and concurrent migration OK');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  const first = await snapshot();
  for (let i = 0; i < 2; i++) {
    for (const cmd of ['map', 'prepare', 'verify', 'switch']) transfer(cmd);
    assert.deepEqual(await snapshot(), first);
  }
  assert.deepEqual(await sql('SELECT * FROM document_revisions ORDER BY id'), before);
  const visible = async () =>
    (
      await reader.query(
        "select * from delivery_articles where locale='de' order by article_date desc,post->>'id' COLLATE \"C\""
      )
    ).rows;
  const original = (await visible())[0];
  assert.equal(original.post.id, 'blog-sample-a');
  assert.equal(original.post.title, 'Artikel a');
  assert.equal(original.post.updatedAt, historical);
  const bid = (await sql("SELECT id FROM content_items WHERE source_key='blog-sample-b'"))[0].id;
  for (const remove of [true, false])
    await transaction(async (c) => activate(c, await prepare(c, [{ id: bid, version: 1, remove }])));
  assert.equal((await visible())[1].post.updatedAt, historical);
  await transaction(async (c) => {
    const b = (
      await c.query(
        "UPDATE documents SET draft=jsonb_set(draft,'{title,de}',to_jsonb('Neu'::text)),version=2 WHERE id='blog-sample-b' RETURNING *"
      )
    ).rows[0];
    const item = await saveBlog(c, b.draft, b.version);
    await activate(c, await prepare(c, [{ id: item.id, version: 2 }]));
  });
  const [a, b] = await visible();
  assert.equal(b.post.title, 'Neu');
  assert.deepEqual(a.post, original.post);
  const row = (await sql("SELECT * FROM content_items WHERE source_key='blog-sample-a'"))[0];
  assert.equal(row.version, 5);
  assert.equal(row.draft.unknown.v, 123);
  assert.equal((await sql('SELECT id FROM core_revisions WHERE document_id=$1', [row.id])).length, 1);
  await assert.rejects(reader.query('SELECT * FROM content_items'), { code: '42501' });
  console.log(
    '01–02 old snapshots, unpublished v5, preserved timestamp, tie, three aborts, two retries and B-only release OK'
  );
} finally {
  await Promise.all([db.end(), reader.end()]);
}
