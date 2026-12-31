import assert from 'node:assert/strict';
import { join, basename } from 'node:path';
import { mkdir, mkdtemp, writeFile, readFile, appendFile } from 'node:fs/promises';
import { db, transaction, mediaDirectory } from '../src/lib/server/db.ts';
import { state, prepare, activate, rollback } from '../src/lib/server/publication.ts';
import { change, type Item } from '../src/lib/server/records.ts';
import { replaceKit } from '../src/lib/server/replacement.ts';
import type { Fields } from '../src/lib/content.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const initial = await transaction(state);
try {
  const items: Item[] = (
    await db.query(
      "SELECT * FROM content_items WHERE draft ? 'domain' ORDER BY (draft->>'rank')::bigint"
    )
  ).rows;
  const model = items.find((m) => m.draft.domain === 'model')!;
  const kit = items.find((x) => x.id === model.draft.kitId)!;
  const other = items.find((x) => x.draft.domain === 'kit' && x.id !== kit.id)!;
  const root = mediaDirectory() + '-inbox';
  await mkdir(root, { recursive: true });
  const folder = await mkdtemp(join(root, 'exchange-'));
  const contents = async (source: Item, role: string) => {
    const key = (
      await db.query('SELECT storage_key FROM assets WHERE id=$1', [source.draft.files[role].fileId])
    ).rows[0].storage_key;
    return readFile(join(mediaDirectory(), key));
  };
  for (const [role, file] of Object.entries({
    pdf: 'guide.pdf',
    inspection: 'inspection.json',
    csv: 'parts.csv',
    xml: 'parts.xml',
    targets: 'targets.bin'
  }))
    await writeFile(join(folder, file), await contents(role === 'pdf' ? other : kit, role), {
      flag: 'wx'
    });
  const q = {
    id: kit.id,
    folder: basename(folder),
    version: kit.version,
    pages: '1,2',
    action: 'compare'
  };
  await assert.rejects(replaceKit(q), /PDF-Version/);
  const pdf = join(folder, 'guide.pdf');
  await writeFile(pdf, await contents(kit, 'pdf'));
  const result = (await replaceKit(q)) as Fields;
  assert.equal(result.changes.length, 0);
  await appendFile(pdf, '\n% local test copy\n');
  await assert.rejects(
    replaceKit({ ...q, action: 'adopt', signature: result.signature }),
    /neu vergleichen/
  );
  const updated = (await replaceKit(q)) as Fields;
  await replaceKit({ ...q, action: 'adopt', signature: updated.signature });
  await assert.rejects(replaceKit(q), /Versionskonflikt/);
  const next = (await db.query('SELECT * FROM content_items WHERE id=$1', [kit.id])).rows[0];
  assert.equal(next.draft.pages.length, 2);
  const id = next.draft.files.pdf.fileId;
  const publicFile = async () =>
    !!(await db.query('SELECT FROM delivery_images WHERE id=$1', [id])).rowCount;
  assert.ok(!(await publicFile()));
  const publish = async (show: boolean) =>
    transaction(async (c) => {
      const current = (await c.query('SELECT * FROM content_items WHERE id=$1', [model.id])).rows[0];
      const x = await change(c, current, {
        ...current.draft,
        downloads: { ...current.draft.downloads, pdf: show }
      });
      const r = await prepare(
        c,
        [x, next].map(({ id, version }) => ({ id, version }))
      );
      await activate(c, r);
      const out = (
        await c.query(
          "SELECT payload FROM release_outputs WHERE release_id=$1 AND document_id=$2 AND locale='de'",
          [r, x.id]
        )
      ).rows[0].payload.model;
      assert.equal(!!out.downloads.pdf, show);
      assert.equal(out.guide.pages.length, 2);
      return r;
    });
  const previews = await publish(false);
  assert.ok(!(await publicFile()));
  await publish(true);
  assert.ok(await publicFile());
  await transaction(async (c) => rollback(c, previews, (await state(c)).generation));
  assert.ok(await publicFile());
  console.log(
    'Known foreign PDF, changed package, stale version, generated previews, withheld PDF, explicit publication and historical access'
  );
} finally {
  if ((await transaction(state)).release_id !== initial.release_id)
    await transaction(async (c) => rollback(c, initial.release_id, (await state(c)).generation));
  await db.end();
}
