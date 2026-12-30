import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { db, transaction } from './db.ts';
import { requireValue, uuid, identity, change, type Client, type Item } from './records.ts';
import { prepare, reindex, state } from './publication.ts';
import { bytes, type Stored } from './media.ts';
import { renderPage } from './formats.ts';
import { ingest } from './library.ts';
import { type Fields } from '../content.ts';
import { verifyResource } from './profiles.ts';
const order = z
  .array(z.int().positive())
  .min(1)
  .max(24)
  .refine((a) => new Set(a).size === a.length);
const pair = (a: Fields) => ({ fileId: a.id, mediaId: a.media_id });
async function selected(c: Client, id: string) {
  const row = (
    await c.query('SELECT * FROM file_access WHERE id=$1 AND allowed AND NOT archived', [
      z.uuid().parse(id)
    ])
  ).rows[0];
  requireValue(row, 'Datei gesperrt, archiviert oder unbekannt');
  return row;
}
async function pages(c: Client, source: Fields & Stored, input: number[]) {
  requireValue(source.mime === 'application/pdf', 'PDF wählen');
  const numbers = order.parse(input);
  const missing = numbers.filter((n) => n > source.spec.pages);
  requireValue(
    !missing.length,
    'Fehlende Seiten · ' + missing.join(', ') + ' · PDF hat ' + source.spec.pages + ' Seiten'
  );
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 53))', [source.id]);
  const raw = await bytes(source);
  const out: Fields[] = [];
  for (const n of numbers) {
    const { recipe, image } = await renderPage(raw, n, source.name);
    const existing = (
      await c.query(
        'SELECT * FROM file_access WHERE source_file=$1 AND recipe=$2 AND allowed AND NOT archived ORDER BY created_at LIMIT 1',
        [source.id, recipe]
      )
    ).rows[0];
    if (existing) {
      requireValue(existing.digest === image.digest, 'Abweichende Ableitung');
      await bytes(existing);
      out.push(existing);
      continue;
    }
    const created = await ingest(c, image, randomUUID(), undefined, {
      source: source.id,
      recipe,
      spec: { size: image.data.length }
    });
    out.push(await selected(c, created.file));
  }
  return out;
}
export async function examples() {
  return (
    await db.query(`SELECT i.id,i.version,i.draft,r.version live FROM content_items i
 LEFT JOIN (SELECT m.document_id,rev.version FROM active_release JOIN activations USING(generation) JOIN release_members m USING(release_id) JOIN core_revisions rev ON rev.id=m.revision_id)r ON i.id=r.document_id
 WHERE i.origin='media-example' ORDER BY i.id DESC LIMIT 100`)
  ).rows;
}
export async function example(input: unknown) {
  const op = z
    .object({
      id: uuid.optional(),
      version: z.int().optional(),
      group: z.string().trim().max(80).optional(),
      url: z.string().max(2048).optional(),
      action: z.enum(['generate', 'prepare']),
      profile: z.string(),
      name: z.string().trim().min(1).max(120),
      source: z.uuid().optional(),
      pages: order.optional(),
      download: z.boolean().default(false),
      files: z.record(z.string(), z.uuid()).default({})
    })
    .parse(input);
  return transaction(async (c) => {
    const files: Fields = {};
    const draft: Fields = { name: op.name, profile: op.profile, files };
    const assets: Fields[] = [];
    if (op.profile === 'document') {
      const source = await selected(c, op.source!);
      const images = await pages(c, source, op.pages!);
      if (op.action === 'generate')
        return { images: images.map((x) => ({ file: x.id, page: x.recipe.page })) };
      for (const a of images) files['page-' + a.recipe.page] = pair(a);
      if (op.download) files.download = pair(source);
      draft.pages = op.pages;
      draft.sourceId = source.id;
      assets.push(source, ...images);
    }
    if (op.profile !== 'document') {
      for (const [role, id] of Object.entries(op.files)) {
        requireValue(
          ['poster', 'video', 'low', 'high', 'assembly', 'inspection', 'environment'].includes(role),
          'Unbekannte Rolle'
        );
        const a = await selected(c, id);
        files[role] = pair(a);
        assets.push(a);
      }
      if (op.profile === 'model') draft.group = op.group;
      if (op.profile === 'external') draft.url = op.url;
    }
    verifyResource(draft, assets);
    let doc: Item;
    if (op.id) {
      const old = (
        await c.query("SELECT * FROM content_items WHERE id=$1 AND origin='media-example' FOR UPDATE", [
          op.id
        ])
      ).rows[0];
      requireValue(
        old && old.version === op.version && old.draft.profile === op.profile,
        'Versionskonflikt. Beispiel neu laden.'
      );
      doc = await change(c, old, draft);
    } else doc = await identity(c, 'resource', randomUUID(), draft, 1, 2, 'media-example');
    const docs = [doc];
    if (op.profile === 'document') {
      const current = await identity(
        c,
        'resource',
        doc.id,
        { profile: 'timeline', name: 'Timeline · ' + op.name, files: {}, resourceId: doc.id },
        1,
        2,
        'media-timeline'
      );
      docs.push(
        current.draft.name === 'Timeline · ' + op.name
          ? current
          : await change(c, current, { ...current.draft, name: 'Timeline · ' + op.name })
      );
    }
    for (const d of docs) await reindex(c, d);
    const candidate = await prepare(
      c,
      docs.map(({ id, version }) => ({ id, version }))
    );
    return { id: doc.id, candidate };
  });
}
