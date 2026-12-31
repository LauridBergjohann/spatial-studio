import { localFiles } from './file-origin.ts';
import type { Client } from './records.ts';
import type { Fields } from '../content.ts';
import { decorated } from './website.ts';
import { preview } from './publication.ts';
import { listChanges } from '../model-query.ts';
function diff(out: Fields[], a: any, b: any, path = '') {
  if (a === b) return;
  if ((typeof a === 'object' && a) || (typeof b === 'object' && b)) {
    for (const k of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]))
      diff(out, a?.[k], b?.[k], path + '/' + k);
  } else out.push({ path, before: a, after: b });
}
export async function comparison(c: Client, active: string, release: string) {
  const { outputs, differences } = await preview(c, release);
  const selection: Fields[] = (await c.query('SELECT selection FROM releases WHERE id=$1', [release]))
    .rows[0].selection;
  const old = (
    await c.query('SELECT document_id,locale,payload FROM release_outputs WHERE release_id=$1', [active])
  ).rows;
  localFiles(old);
  localFiles(outputs);
  const index = new Map(
    decorated(old.filter((x) => x.locale === 'de'))
      .concat(decorated(old.filter((x) => x.locale === 'en')))
      .map((x) => [x.document_id + x.locale, x])
  );
  const changes = [];
  for (const x of [
    ...decorated(outputs.filter((x) => x.locale === 'de')),
    ...decorated(outputs.filter((x) => x.locale === 'en'))
  ]) {
    const key = x.document_id + x.locale,
      previous = index.get(key),
      fields: Fields[] = [];
    index.delete(key);
    if (x.payload?.fileId) continue;
    diff(fields, previous?.payload, x.payload);
    const cards = listChanges(previous?.payload, x.payload);
    changes.push({
      id: x.document_id,
      cards,
      lang: x.locale,
      path: x.payload.slug,
      ...(x.payload.titleSource ? { title: x.payload.seoTitle, source: x.payload.titleSource } : {}),
      fields
    });
  }
  for (const x of index.values())
    changes.push({
      id: x.document_id,
      lang: x.locale,
      removed: true,
      fields: [{ path: 'Adresse', before: x.payload.slug }]
    });
  // Include descendants with explicit paths even when their addresses did not change.
  const paths = (
    await c.query(
      `WITH RECURSIVE tree AS (
 SELECT m.document_id, r.snapshot FROM release_members m JOIN core_revisions r ON r.id=m.revision_id WHERE m.release_id=$1 AND m.document_id=ANY($3) AND snapshot ? 'pageSpec'
 UNION SELECT m.document_id,r.snapshot FROM tree t JOIN core_revisions r ON r.snapshot#>>'{position,parentId}'=t.document_id::text JOIN release_members m ON m.revision_id=r.id AND m.release_id=$1
 ) SELECT p.document_id,p.locale,p.path AS after,b.path AS before,t.snapshot#>>ARRAY['position','explicit',p.locale] AS exception,
 o.payload->>'searchable' search,o.payload->>'sitemap' sitemap,
 (SELECT jsonb_agg(jsonb_build_object('id',f.source_id,'role',f.role,'field',f.pointer)) FROM content_refs f JOIN release_members m ON m.revision_id=f.revision_id AND m.release_id=$2 WHERE f.target_id=p.document_id AND f.locale=p.locale) incoming
 FROM tree t JOIN release_routes p USING(document_id) JOIN release_outputs o USING(release_id,document_id,locale)
 LEFT JOIN release_routes b ON b.release_id=$2 AND b.document_id=p.document_id AND b.locale=p.locale WHERE p.release_id=$1 ORDER BY p.path,p.locale`,
      [release, active, selection.map((x) => x.id)]
    )
  ).rows;
  const withdrawals = (
    await c.query(
      `SELECT target_id,source_id,locale,pointer,role FROM release_members m JOIN content_refs f ON f.revision_id=m.revision_id WHERE m.release_id=$1 AND f.target_id=ANY($2)`,
      [active, selection.filter((x) => x.remove).map((x) => x.id)]
    )
  ).rows;
  return { selection, changes, differences, paths, withdrawals };
}
