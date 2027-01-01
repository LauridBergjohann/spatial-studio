import { checkValues, configure, preset, records, typeList } from './collection-types.ts';
import { checkDetails } from '../detail.ts';
import { geometry } from './geometry.ts';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { type Fields, trans, locales } from '../content.ts';
import { labels, newModel, type Family } from '../domain.ts';
import { type Client, type Item, change, requireValue, uuid } from './records.ts';
import { state, reindex } from './publication.ts';
import { register } from './domain-store.ts';
import { outline, sectionAssets } from './structure.ts';
import { slugFor } from '../routes.ts';
import { table } from './replacement.ts';
export async function catalogue(c: Client, q: URLSearchParams) {
  if (q.has('types')) return typeList(c);
  if (q.has('entries')) return records(c, q.get('entries')!);
  if (q.has('geometry')) return geometry(c, q.get('geometry')!);
  if (q.has('kit')) return table(c, q.get('kit')!);
  const active = await state(c);
  if (q.has('id')) {
    const id = uuid.parse(q.get('id'));
    const detail = (
      await c.query(
        "SELECT draft-'basis' draft,version,discardable_domain(d) AS can_discard FROM content_items d WHERE id=$1 AND draft ? 'domain'",
        [id]
      )
    ).rows[0];
    requireValue(detail, 'Eintrag fehlt');
    const uses = (
      await c.query(
        `SELECT DISTINCT f.source_id id,d.kind,d.source_key,d.draft->'title' title,d.draft->>'domain' family,f.pointer,f.role,
 CASE WHEN f.revision_id IS NULL THEN 'Entwurf' ELSE 'Aktiv' END status
 FROM content_refs f JOIN content_items d ON d.id=f.source_id
 WHERE f.target_id=$1 AND (f.revision_id IS NULL OR EXISTS (SELECT FROM release_members WHERE release_id=$2 AND revision_id=f.revision_id))
 ORDER BY status,d.source_key,f.pointer`,
        [id, active.release_id]
      )
    ).rows;
    return {
      ...detail,
      uses,
      assets: await sectionAssets(c, detail.draft.sections),
      settings: detail.draft.domain === 'model' ? await preset(c) : undefined
    };
  }
  const result = (await outline(c, new URLSearchParams())) as Fields;
  const domains = (
    await c.query(
      `SELECT d.id,d.kind,d.source_key,d.version,d.archived_at,d.draft->>'domain' family,d.draft->'title' title,d.draft->>'poster' poster,d.draft->>'designerId' designer,d.draft->>'seriesId' series,d.draft->>'age' age,d.draft->'rank' rank,d.draft->>'code' code,r.version live,
 (SELECT count(DISTINCT source_id)::int FROM content_refs WHERE target_id=d.id AND revision_id IS NULL) uses,
 EXISTS(SELECT FROM content_refs f LEFT JOIN file_access a ON a.id=f.file_id WHERE f.source_id=d.id AND f.revision_id IS NULL AND (f.issue IS NOT NULL OR a.allowed=false)) problem
 FROM domain_entries e JOIN content_items d ON d.id=e.id LEFT JOIN release_members m ON m.document_id=d.id AND m.release_id=$1 LEFT JOIN core_revisions r ON r.id=m.revision_id
 ORDER BY CASE WHEN jsonb_typeof(d.draft->'rank')='number' THEN (d.draft->>'rank')::numeric END,d.draft#>>'{title,de}',d.id`,
      [active.release_id]
    )
  ).rows;
  const index = new Map<string, Fields>(result.rows.map((v: Fields) => [v.id, v]));
  for (const x of domains) {
    if (
      x.family === 'model' &&
      (typeof x.rank !== 'number' || !Number.isSafeInteger(x.rank) || x.rank < 0)
    ) {
      x.problem = true;
      x.rank = Number.MAX_SAFE_INTEGER;
    }
    index.set(x.id, { ...index.get(x.id), ...x });
  }
  return { ...result, rows: [...index.values()] };
}
const editable: Record<string, string> = {
  model:
    'title subtitle eyebrow description sections detailOrder position seoTitle seoDescription navigationTitle slugMode indexable sitemap searchable age rank kitId poster media designerId seriesId related collections story downloads query annotations',
  designer: 'title',
  series: 'title',
  reference: 'title url src alt',
  collection: 'title introduction refs cardSize',
  credits: 'title names'
};
export async function writeDomain(c: Client, q: Fields) {
  if (['type', 'entry', 'discardEntry', 'publishEntry', 'withdrawEntry'].includes(q.action))
    return configure(c, q);
  await c.query('SELECT pg_advisory_xact_lock(40404)');
  const active = await state(c);
  requireValue(q.generation === active.generation, 'Versionskonflikt · Veröffentlichung geändert');
  let item: Item | undefined;
  if (q.id) {
    item = (
      await c.query("SELECT * FROM content_items WHERE id=$1 AND draft ? 'domain' FOR UPDATE", [
        uuid.parse(q.id)
      ])
    ).rows[0];
    requireValue(
      item && item.version === q.version,
      'Versionskonflikt · Eigene Fassung sichern und neu laden'
    );
  }
  const family: Family = item?.draft.domain ?? q.family;
  requireValue(Object.hasOwn(labels, family), 'Art wählen');
  const result = async (x: Item) => {
    await reindex(c, x);
    return { id: x.id, version: x.version };
  };
  if (q.action === 'create' || q.action === 'copy') {
    requireValue(family !== 'kit' && !!item === (q.action === 'copy'), 'Fassung prüfen');
    const parent = (
      await c.query("SELECT id FROM content_items WHERE kind='catalog' AND source_key='brick-design'")
    ).rows[0]?.id;
    requireValue(parent, 'Zuerst Modellkatalog übernehmen');
    const code =
      family === 'reference'
        ? String(q.code ?? '').trim()
        : family === 'model'
          ? 'brick-' + randomUUID().slice(0, 12)
          : randomUUID();
    requireValue(/^[a-zA-Z0-9._-]{1,100}$/.test(code), 'Eindeutige Referenzkennung angeben');
    const fresh: Fields =
      family === 'model'
        ? newModel(parent)
        : {
            domainSpec: 1,
            domain: family,
            title: trans(),
            ...(family === 'collection'
              ? { introduction: trans(), cardSize: 'm', refs: [] }
              : family === 'reference'
                ? { code, url: '', src: '', alt: trans() }
                : family === 'credits'
                  ? { names: [] }
                  : {})
          };
    if (!item && family === 'model') fresh.age = (await preset(c)).draft.ageDefault;
    if (item) {
      Object.assign(fresh, item.draft);
      delete fresh.basis;
      for (const l of locales) fresh.title[l] += l === 'de' ? ' · Kopie' : ' · Copy';
      if (family === 'reference') fresh.code = code;
      if (family === 'model') {
        fresh.rank = Date.now();
        fresh.position = { parentId: fresh.position.parentId, slug: trans() };
        fresh.slugMode = trans('auto', 'auto');
      }
      const renew = (v: any) => {
        if (!v || typeof v !== 'object') return;
        if (v._key) v._key = randomUUID();
        Object.values(v).forEach(renew);
      };
      renew(fresh);
    }
    return result(await register(c, family, code, fresh));
  }
  requireValue(item, 'Eintrag wählen');
  if (q.action === 'discard') {
    requireValue(q.confirm === true, 'Verwerfen zuerst bestätigen.');
    const { rowCount } = await c.query('SELECT FROM active_release WHERE generation=$1 FOR SHARE', [
      active.generation
    ]);
    requireValue(rowCount, 'Versionskonflikt · Veröffentlichung geändert');
    const check = await c.query('SELECT discardable_domain(d) ok FROM content_items d WHERE id=$1', [
      item.id
    ]);
    requireValue(
      check.rows[0]?.ok,
      'Dieser Eintrag wird verwendet oder hat eine geschützte Fassung. Verwendungen prüfen oder archivieren.'
    );
    await c.query('DELETE FROM content_refs WHERE source_id=$1 AND revision_id IS NULL', [item.id]);
    const removed = await c.query('DELETE FROM content_items WHERE id=$1 AND version=$2 RETURNING id', [
      item.id,
      q.version
    ]);
    requireValue(removed.rowCount, 'Versionskonflikt · Liste neu laden');
    return { discarded: true, id: item.id };
  }
  if (['archive', 'restore'].includes(q.action)) {
    const archive = q.action === 'archive';
    requireValue(family !== 'kit', 'Bausätze bleiben für historische Stände erhalten');
    if (archive) {
      const blockers = await c.query(
        `SELECT DISTINCT d.source_key FROM content_refs f JOIN content_items d ON d.id=f.source_id
   WHERE f.target_id=$1 AND ((f.revision_id IS NULL AND d.archived_at IS NULL) OR EXISTS(SELECT FROM release_members WHERE release_id=$2 AND revision_id=f.revision_id))`,
        [item.id, active.release_id]
      );
      requireValue(
        !blockers.rowCount,
        'Verwendet von ' + blockers.rows.map((x) => x.source_key).join(', ')
      );
      requireValue(
        !(
          await c.query('SELECT FROM release_members WHERE release_id=$1 AND document_id=$2', [
            active.release_id,
            item.id
          ])
        ).rowCount,
        'Zuerst in der Freigabe zurücknehmen'
      );
    }
    await c.query('UPDATE content_items SET archived_at=CASE WHEN $2 THEN now() END WHERE id=$1', [
      item.id,
      archive
    ]);
    return result(await change(c, item, item.draft));
  }
  requireValue(
    q.action === 'save' && editable[family] && !(item as Fields).archived_at,
    'Aktion prüfen'
  );
  const d = { ...item.draft };
  for (const k of editable[family].split(' ')) {
    if (q.draft[k] === undefined) delete d[k];
    else d[k] = q.draft[k];
  }
  requireValue(
    locales.every((l) => typeof d.title?.[l] === 'string'),
    'Titel prüfen'
  );
  if (family === 'model') {
    checkDetails(d);
    const settings = await preset(c);
    if (q.draft.attributes !== undefined) {
      requireValue(settings.version === q.settingsVersion, 'Versionskonflikt · Felder neu laden');
      checkValues(settings.draft.fields, item.draft.attributes, q.draft.attributes);
      d.attributes = q.draft.attributes;
    }
    requireValue(
      Number.isSafeInteger(d.rank) && d.rank >= 0,
      'Position im Katalog · Eine ganze Zahl ab 0 eingeben'
    );
    requireValue(d.position?.parentId !== item.id && !d.position?.home, 'Elternseite prüfen');
    const published = !!(
      await c.query("select from route_claims where document_id=$1 AND namespace='go'", [item.id])
    ).rowCount;
    d.position = { parentId: uuid.parse(d.position.parentId), slug: d.position.slug };
    for (const l of locales) {
      if (d.slugMode?.[l] === 'auto' && !published) d.position.slug[l] = slugFor(d.title[l]);
      if (published && d.slugMode?.[l] === 'auto') {
        d.position.slug[l] = item.draft.position.slug[l];
        d.slugMode[l] = 'manual';
      }
    }
    if (d.kitId && d.annotations?.length) {
      const t = await table(c, d.kitId),
        ids = new Set(t.rows.map((x) => x.id));
      requireValue(
        d.annotations.every((a: Fields) => ids.has(a.id)),
        'Beschriftung ohne Position'
      );
    }
  }
  return result(isDeepStrictEqual(d, item.draft) ? item : await change(c, item, d));
}
