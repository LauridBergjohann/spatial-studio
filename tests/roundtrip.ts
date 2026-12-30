import assert from 'node:assert/strict';
import { db, transaction } from '../src/lib/server/db.ts';
import { state } from '../src/lib/server/publication.ts';
import { edit, outline } from '../src/lib/server/structure.ts';
import { loadDocument, save } from '../src/lib/server/editorial.ts';
import { clone, translated } from '../src/lib/document.ts';
import type { Fields } from '../src/lib/content.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const flat = (items: Fields[]): Fields[] =>
  items.flatMap((s) => [
    s,
    ...(s.type === 'grid' ? s.blocks.flatMap((b: Fields) => flat(b.sections)) : [])
  ]);
const clean = (o: Fields) => JSON.parse(JSON.stringify(o, (k, v) => (k === '_key' ? undefined : v)));
let sections = 0,
  keys = 0;
function match(a: Fields, b: Fields) {
  assert.deepEqual(clean(a), clean(b));
  const original = flat(a.sections),
    updated = flat(b.sections);
  original.forEach((s, i) => {
    if (s._key) {
      assert.equal(s._key, updated[i]._key);
      keys++;
    }
  });
}
async function check(open: () => Promise<Fields>, write: (r: Fields) => Promise<unknown>) {
  let current = await open();
  await write(clone(current));
  const after = await open();
  match(current.draft, after.draft);
  current = after;
  for (let i = 0; i < flat(current.draft.sections).length; i++) {
    const expected = clone(current);
    translated(flat(expected.draft.sections)[i], 'title', 'de', 'Prüfung ' + ++sections);
    await write(clone(expected));
    current = await open();
    match(expected.draft, current.draft);
  }
}
try {
  const before = await transaction(state);
  const pages = (
    await db.query("SELECT id FROM content_items WHERE kind='catalog' AND draft->>'template'='standard'")
  ).rows;
  assert.equal(pages.length, 20);
  for (const { id } of pages) {
    await check(
      () => transaction((c) => outline(c, new URLSearchParams({ id }))) as Promise<Fields>,
      ({ draft, version }) => transaction((c) => edit(c, { action: 'save', id, draft, version }))
    );
  }
  const posts = (await db.query('SELECT id FROM documents')).rows;
  for (const { id } of posts)
    await check(
      async () => (await loadDocument(id)).document,
      ({ draft, version }) => {
        const form = new FormData();
        form.set('draft', JSON.stringify(draft));
        form.set('version', String(version));
        return save(id, form, false);
      }
    );
  assert.deepEqual(await transaction(state), before);
  console.log(
    'Unchanged save, single-field writes, reread and unchanged public state',
    pages.length,
    posts.length,
    sections,
    keys
  );
} finally {
  await db.end();
}
