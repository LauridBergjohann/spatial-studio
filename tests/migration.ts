import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, readdir, writeFile, mkdir, copyFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { database, db, transaction } from '../src/lib/server/db.ts';
import { publish } from '../src/lib/server/publication.ts';
import { privateUrl, resolvePost, locales, type Draft } from '../src/lib/content.ts';
import { source } from '../scripts/source.ts';
import { bytes } from '../src/lib/server/media.ts';

const cutoff = '2026-12-30T06:50:40Z';
const root = '../bergjohann-com-studio-test';
const folder = join('.local', database);
const count = async (table: string) =>
  Number((await db.query('SELECT count(*) n FROM ' + table)).rows[0].n);
async function snapshot() {
  const rows = [];
  for (const table of [
    'documents',
    'published_documents',
    'document_revisions',
    'assets',
    'blog_imports'
  ])
    rows.push((await db.query('SELECT to_jsonb(t) row FROM ' + table + ' t ORDER BY 1')).rows);
  const files = await readdir(folder).catch(() => [] as string[]);
  return {
    ...rows,
    files: await Promise.all(files.sort().map(async (f) => [f, (await stat(join(folder, f))).mtimeMs]))
  };
}
function batch(mode = '--apply', dir = root, code = 0) {
  const cmd = spawnSync(process.execPath, ['scripts/import-blog.ts', mode, dir, cutoff], {
    encoding: 'utf8',
    windowsHide: true
  });
  if (cmd.status !== code) console.log(cmd.stdout, cmd.stderr);
  assert.equal(cmd.status, code);
  return JSON.parse(cmd.stdout.slice(0, cmd.stdout.indexOf('\n}') + 2)).report as Array<{
    id: string;
    state: string;
    action: string;
    fields: string[];
  }>;
}

export function verifyPilot() {
  assert.match(database, /^studio_test_[a-f0-9]{12}$/);
  const plan = batch('--dry-run').find((p) => p.id === 'blog-relaunch');
  assert.equal(plan?.state, 'identisch');
  assert.equal(plan?.action, 'veröffentlichen');
  console.log('Untouched legacy pilot recognized, dry run left it private.');
}

export async function migration() {
  assert.match(database, /^studio_test_[a-f0-9]{12}$/);
  const before = await snapshot();
  const dry = batch('--dry-run');
  assert.ok(dry.every((x) => x.state === 'neu'));
  assert.deepEqual(await snapshot(), before);
  const report = batch();
  assert.deepEqual(report, dry);
  const stored = (await db.query('SELECT * FROM assets')).rows;
  for (const asset of stored) await bytes(asset);
  const repo = await source(root, Date.parse(cutoff), stored);
  const used = new Set<string>();
  let visible = 0;
  for (const name of repo.files) {
    const item = await repo.load(name);
    for (const file of item.files) used.add(file.digest);
    const doc = (await db.query('SELECT * FROM documents WHERE id=$1', [item.draft.id])).rows[0];
    assert.deepEqual(repo.diff(item.draft, doc.draft), []);
    assert.equal(!!doc.released_version, item.visible);
    if (!item.visible) continue;
    visible++;
    for (const l of locales) {
      const { post, search_body } = (
        await db.query(
          'SELECT post,search_body FROM published_documents WHERE document_id=$1 AND locale=$2',
          [doc.id, l]
        )
      ).rows[0];
      const expected = resolvePost(item.draft, l);
      const normalize = (value: unknown) =>
        JSON.parse(JSON.stringify(value).replaceAll('/private/', process.env.ORIGIN + '/media/'));
      assert.deepEqual(post.sections, normalize(expected.sections));
      assert.deepEqual(post.image, normalize(expected.image));
      assert.equal(post.teaserFrom, expected.teaserFrom);
      assert.equal(post.updatedAt, item.draft.updatedAt);
      assert.equal(post.publishedAt, item.draft.publishedAt);
      assert.equal(post.slug, item.draft.slugs[l]);
      assert.ok(search_body.length > 0);
      assert.doesNotMatch(search_body, /\/media\/|\/private\/|\.webp|https?:\/\//);
    }
  }
  assert.equal(stored.length, used.size);
  assert.equal(await count('document_revisions'), visible);
  assert.equal(await count('published_documents'), 2 * visible);
  const full = await snapshot();
  assert.ok(batch().every((x) => x.state === 'identisch'));
  assert.deepEqual(await snapshot(), full);
  console.log(
    'Reference migration verified',
    visible,
    'published pairs,',
    stored.length,
    'unique images. Dry run and repeat unchanged.'
  );
  // Simulate a 0.2 projection without an index and restore it from published sections.
  await db.query('UPDATE published_documents SET search_body=NULL');
  const backfill = spawnSync(process.execPath, ['scripts/migrate.ts'], {
    encoding: 'utf8',
    windowsHide: true
  });
  assert.equal(backfill.status, 0);
  assert.deepEqual(await snapshot(), full);
  const fixture = join(folder, 'fixture');
  const data = join(fixture, 'src/lib/server/data');
  const path = join(data, 'blog');
  await mkdir(join(data, 'pages'), { recursive: true });
  await mkdir(path, { recursive: true });
  await mkdir(join(fixture, 'static'));
  await writeFile(join(data, 'pages/index.json'), '[]');
  await writeFile(join(path, 'tags.json'), '{}');
  await copyFile(join(root, 'static/assets/home/day.webp'), join(fixture, 'static/day.webp'));
  const raw = JSON.parse(
    await readFile(join(root, 'src/lib/server/data/blog/blog-relaunch.json'), 'utf8')
  );
  const sample = (id: string) => ({
    ...raw,
    id: 'blog-' + id,
    tags: [],
    projectIds: [],
    sections: raw.sections.slice(0, 1),
    slugs: { de: 'blog/' + id, en: 'blog/' + id },
    image: { ...raw.image, src: '/day.webp', srcDark: undefined }
  });
  const write = (d: Draft) => writeFile(join(path, d.id + '.json'), JSON.stringify(d));
  await write({ ...sample('future'), publishedAt: '2099-01-01T10:00:00Z' });
  await write({ ...sample('draft'), status: 'draft' });
  await write({ ...sample('missing'), image: { ...sample('missing').image, src: '/absent.webp' } });
  await write({ ...sample('bad'), slugs: { de: 'blog/feed', en: 'blog/test' } });
  await write({
    ...sample('collision'),
    slugs: { de: 'blog/free', en: 'blog/warum-ich-wieder-blogge' }
  });
  await write({ ...sample('valid'), updatedAt: '2026-11-15T10:30:00+01:00' });
  const results = batch('--apply', fixture, 1);
  for (const id of ['bad', 'missing'])
    assert.equal(results.find((p) => p.id === 'blog-' + id)?.state, 'Fehler');
  assert.equal(results.find((p) => p.id === 'blog-collision')?.state, 'Konflikt');
  assert.equal(await count('documents'), repo.files.length + 3);
  assert.equal(await count('assets'), used.size);
  const active = (await db.query("SELECT post FROM published_documents WHERE document_id='blog-valid'"))
    .rows;
  assert.equal(active.length, 2);
  assert.ok(active.every((p) => p.post.updatedAt === '2026-11-15T10:30:00+01:00'));
  assert.equal(await count('published_documents'), 2 * (visible + 1));
  await db.query(
    "UPDATE documents SET draft=jsonb_set(draft,'{title,de}',to_jsonb('Editing'::text)),version=version+1 WHERE id='blog-valid'"
  );
  const modified = await snapshot();
  const again = batch('--apply', fixture, 1);
  assert.ok(
    again.some(
      (x) => x.id === 'blog-valid' && x.state === 'lokal geändert' && x.fields.includes('title.de')
    )
  );
  assert.deepEqual(await snapshot(), modified);
  await write(sample('missing'));
  await write({
    ...sample('valid'),
    updatedAt: '2026-11-15T10:30:00+01:00',
    description: { de: 'Change', en: 'Change' }
  });
  const retry = batch('--apply', fixture, 1);
  assert.equal(retry.find((p) => p.id === 'blog-valid')?.state, 'Konflikt');
  assert.equal(await count('document_revisions'), visible + 2);
  console.log(
    'Existing publication backfill, future, draft, missing image, retry, updatedAt, reserved and duplicate slugs, conflicts OK.'
  );
}

export async function populate() {
  assert.match(database, /^studio_test_[a-f0-9]{12}$/);
  const { draft } = (await db.query("SELECT draft FROM documents WHERE id='blog-relaunch'")).rows[0];
  const image = (await db.query('SELECT id FROM assets WHERE released_at IS NOT NULL LIMIT 1')).rows[0];
  for (let i = 0; i < 21; i++) {
    const id = 'blog-page-' + String(i).padStart(2, '0');
    const d = {
      ...draft,
      id,
      image: { ...draft.image, src: privateUrl(image.id) },
      slugs: { de: 'blog/' + id, en: 'blog/' + id },
      sections: draft.sections.slice(0, 2),
      publishedAt: '2023-01-01T00:00:00Z'
    };
    await transaction(async (client) => {
      await client.query('INSERT INTO documents(id,draft) VALUES($1,$2)', [id, d]);
      await publish(client, d, 1);
    });
  }
}
