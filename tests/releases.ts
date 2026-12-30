import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { db, reader, database } from '../src/lib/server/db.ts';
import { type Draft, privateUrl } from '../src/lib/content.ts';

export async function releases(
  origin: string,
  cookie: string,
  draft: Draft,
  post: (d: Draft, v: number, action?: string) => Promise<Response>,
  delivery: (path?: string, lang?: string, method?: string) => Promise<Response>
) {
  assert.match(database, /^studio_test_[a-f0-9]{12}$/);
  const api = origin + '/api/v1/posts?locale=de';
  const page = origin + '/editor/' + draft.id;
  assert.equal((await fetch(api)).status, 401);
  assert.equal((await fetch(api, { headers: { Authorization: 'Bearer wrong' } })).status, 401);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'])
    assert.equal((await delivery('', 'de', method)).status, 405);
  assert.equal((await delivery('', 'fr')).status, 400);
  assert.equal((await delivery('/blog/unknown')).status, 404);
  assert.equal(
    (await fetch(origin + '/api/auth/sign-up/email', { method: 'POST', headers: { Origin: origin } }))
      .status,
    404
  );
  assert.equal(
    (
      await fetch(page + '?/save', {
        method: 'POST',
        headers: { Origin: origin, Authorization: 'Bearer ' + process.env.DELIVERY_KEY }
      })
    ).status,
    401
  );
  assert.equal(
    (
      await fetch(page + '?/publish', {
        method: 'POST',
        headers: { Origin: 'https://example.invalid', cookie },
        body: new URLSearchParams()
      })
    ).status,
    403
  );
  const privateImage = await fetch(origin + draft.image.src, { headers: { cookie } });
  assert.equal(privateImage.status, 200);
  assert.equal(privateImage.headers.get('cache-control'), 'private, no-store');
  assert.equal(
    (await fetch(page, { headers: { cookie } })).headers.get('cache-control'),
    'private, no-store'
  );
  const posts = await (await delivery()).json();
  assert.equal(posts.posts.length, 1);
  assert.deepEqual(posts.posts[0].slugs, draft.slugs);
  assert.ok(posts.posts[0].minutes >= 1);
  assert.ok(!('sections' in posts.posts[0]));
  const detail = async () => await (await delivery('/' + draft.slugs.de)).json();
  const old = await detail();
  const pair = old.sections.find((s: { type: string }) => s.type === 'comparison').comparison;
  assert.equal(pair.a.image.src, old.image.src);
  assert.equal(pair.b.image.src, old.image.srcDark);
  assert.equal(old.sections[0].blocks[0].text, draft.sections[0].blocks[0].text.de);
  assert.doesNotMatch(
    JSON.stringify(old),
    /\/private\/|"revision"|"draft"|"status"|"storage_key"|"version"/
  );
  assert.equal((await reader.query('SELECT * FROM delivery_images')).rowCount, 2);
  const count = async () => (await db.query('SELECT * FROM document_revisions')).rowCount;
  assert.equal(await count(), 1);
  const failure = async (d: Draft, v = 2) => {
    const result = await (await post(d, v)).json();
    assert.equal(result.type, 'failure');
  };
  await failure(draft, 1);
  const unsafe = structuredClone(draft);
  unsafe.sections[0].blocks[0].text = [{ type: 'link', text: 'X', href: 'javascript:void(0)' }];
  await failure(unsafe);
  const unsupported = structuredClone(draft);
  unsupported.sections[0].type = 'unknown';
  await failure(unsupported);
  const missing = structuredClone(draft);
  missing.description.en = '';
  await failure(missing);
  const changed = structuredClone(draft);
  changed.title.de = 'Zweite Ausgabe';
  changed.sections[0].blocks[0].text.de = 'Neuer Text';
  changed.sections[0].privateNote = 'unpublished';
  const file = await sharp({ create: { width: 128, height: 72, channels: 3, background: '#bf5221' } })
    .jpeg()
    .toBuffer();
  const upload = new FormData();
  upload.set('image', new Blob([new Uint8Array(file)], { type: 'image/jpeg' }), 'version.jpg');
  const response = await fetch(page + '?/upload', {
    method: 'POST',
    headers: { Origin: origin, accept: 'application/json', cookie },
    body: upload
  });
  assert.equal((await response.json()).type, 'success');
  const asset = (await db.query("SELECT * FROM assets WHERE name='version.jpg'")).rows[0];
  const next = origin + '/media/' + asset.id;
  changed.image.src = privateUrl(asset.id);
  assert.equal((await (await post(changed, 2, 'save')).json()).type, 'success');
  assert.deepEqual(await detail(), old);
  assert.equal((await fetch(next)).status, 404);
  assert.equal((await fetch(origin + changed.image.src)).status, 401);
  const path = join('.local', database, asset.storage_key);
  const bytes = await readFile(path);
  await unlink(path);
  await failure(changed, 3);
  assert.equal(await count(), 1);
  assert.deepEqual(await detail(), old);
  assert.equal((await fetch(next)).status, 404);
  await writeFile(path, bytes);
  assert.equal((await (await post(changed, 3)).json()).type, 'success');
  const current = await detail();
  assert.equal(current.title, changed.title.de);
  assert.equal(current.image.src, next);
  assert.equal(current.image.width, 128);
  assert.equal(current.sections[0].blocks[0].text, 'Neuer Text');
  assert.ok(!('privateNote' in current.sections[0]));
  assert.equal((await fetch(next)).status, 200);
  assert.equal((await fetch(old.image.src)).status, 200);
  assert.equal(await count(), 2);
  await assert.rejects(db.query('DELETE FROM document_revisions'), /Immutable revision/);
  const other = { ...draft, id: 'blog-copy', slugs: { ...draft.slugs, de: 'blog/test-copy' } };
  await db.query('INSERT INTO documents (id,draft) VALUES ($1,$2)', [other.id, other]);
  await failure(other, 1);
  assert.equal((await delivery('/blog/test-copy')).status, 404);
  assert.equal(await count(), 2);
  other.slugs.en = 'blog/test-copy';
  other.publishedAt = '2020-05-01T00:00:00Z';
  assert.equal((await (await post(other, 1)).json()).type, 'success');
  assert.deepEqual(
    (await (await delivery()).json()).posts.map((p: Draft) => p.id),
    [draft.id, other.id]
  );
  console.log(
    'API-Fehler, Rechte, Dateiausfall, Konflikte, zweite Freigabe und Sortierung erfolgreich.'
  );
}
