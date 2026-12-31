import { localFiles } from './file-origin.ts';
import type { Client } from './records.ts';
import type { Fields } from '../content.ts';
import { decorated } from './website.ts';
import { preview } from './publication.ts';
import { listChanges } from '../model-query.ts';
import { isDeepStrictEqual as same } from 'node:util';
function impact(before: Fields, after: Fields) {
  const result: string[] = [];
  for (const slot of ['spatial', 'returnStage']) {
    const a = before?.[slot],
      b = after?.[slot];
    if (same(a, b)) continue;
    const from = a?.scene,
      to = b?.scene;
    const context = slot === 'returnStage' ? 'Rückweg' : 'Szene';
    const add = (line: string) => result.push(context + ' · ' + line);
    if (!a || !b) add((to ?? from).title + (a ? ' entfällt' : ' neu'));
    for (const [field, title] of [
      ['camera', 'Kamera'],
      ['portraitCamera', 'Hochformat'],
      ['compactCamera', 'Kompakt'],
      ['environment', 'Umgebung']
    ])
      if (!same(from?.[field], to?.[field])) add(title);
    function keyed(
      list: Fields[] = [],
      next: Fields[] = [],
      key: string,
      describe: (a: Fields | undefined, b: Fields | undefined) => void
    ) {
      const old = new Map(list.map((x) => [x[key], x]));
      for (const v of next) {
        const prior = old.get(v[key]);
        if (!same(prior, v)) describe(prior, v);
        old.delete(v[key]);
      }
      for (const v of old.values()) describe(v, undefined);
    }
    keyed(from?.placements, to?.placements, 'id', (old, next) => {
      const p = (next ?? old)!;
      add(
        [
          p.label || p.title || p.object?.title || p.id,
          p.id,
          !old ? 'neu' : !next ? 'entfällt' : 'geändert',
          ...(old?.href !== next?.href
            ? [(old?.href || 'ohne Link') + ' → ' + (next?.href || 'ohne Link')]
            : []),
          ...(!same(old?.portrait, next?.portrait) ? ['Hochformat'] : [])
        ].join(' · ')
      );
    });
    keyed(a?.rules, b?.rules, 'key', (old, next) => {
      const r = (next ?? old)!;
      add(
        [
          r.profile,
          r.trigger,
          old?.href ?? '–',
          '→',
          next?.href ?? '–',
          r.reverse ? 'Hin und zurück' : 'Hinweg',
          r.shared.join(' + ')
        ].join(' ')
      );
    });
    if (!same(a?.portal, b?.portal) || !same(a?.surfaces, b?.surfaces)) add('Fenster und Ebenen');
    if (!result.length) add('Szeneneinstellungen');
  }
  return result;
}
async function evidence(c: Client, active: string, release: string) {
  const files = (
    await c.query(
      `WITH a AS (SELECT DISTINCT file_id FROM release_files WHERE release_id=$1),
 b AS (SELECT DISTINCT file_id FROM release_files WHERE release_id=$2)
 SELECT f.id,f.name,b.file_id IS NOT NULL added FROM a FULL JOIN b USING(file_id)
 JOIN assets f ON f.id=COALESCE(a.file_id,b.file_id) WHERE a.file_id IS NULL OR b.file_id IS NULL ORDER BY f.name,f.id`,
      [active, release]
    )
  ).rows;
  const overrides = (
    await c.query(
      `SELECT m.document_id id,r.snapshot->'placements' placements,old.snapshot->'placements' previous FROM release_members m JOIN core_revisions r ON m.revision_id=r.id
 LEFT JOIN release_members a ON a.release_id=$1 AND a.document_id=m.document_id LEFT JOIN core_revisions old ON a.revision_id=old.id WHERE m.release_id=$2 AND m.kind='scene' AND a.revision_id IS DISTINCT FROM m.revision_id`,
      [active, release]
    )
  ).rows.flatMap(({ id, placements, previous }) =>
    (placements ?? []).flatMap((p: Fields) => {
      const prior = previous?.find((x: Fields) => x.key === p.key);
      const fields = ['target', 'label', 'objectId', 'hidden']
        .filter((k) => !same(p[k], prior?.[k]))
        .map(
          (k) =>
            (
              ({
                target:
                  p.target === undefined
                    ? 'Ziel geerbt'
                    : p.target === null
                      ? 'ohne Link'
                      : 'lokales Ziel',
                label: p.label ? 'lokale Bezeichnung' : 'Name geerbt',
                objectId: 'Objekt',
                hidden: p.hidden ? 'ausgeblendet' : 'sichtbar'
              }) as Fields
            )[k]
        );
      return fields.length ? [{ id, key: p.key, fields }] : [];
    })
  );
  return { files, overrides };
}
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
      impact: impact(previous?.payload, x.payload),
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
  return {
    selection,
    changes,
    differences,
    paths,
    withdrawals,
    ...(await evidence(c, active, release))
  };
}
