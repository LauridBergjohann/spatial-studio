import { slots, generatedAnchors } from '../slots.ts';
import { verify } from './website.ts';
import { sectionKeys } from '../section-keys.ts';
import { isDeepStrictEqual as same } from 'node:util';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { ContentError, trans, locales, mediaPattern, type Fields } from '../content.ts';
import { AmbiguousLink, slugFor, parseLink } from '../routes.ts';
import {
  digest,
  identity,
  change,
  requireValue,
  uuid,
  isPage,
  referenceIndex,
  canonicalLinks,
  formats,
  type Item,
  type Client
} from './records.ts';
import { state, prepare, activate, rollback, reindex } from './publication.ts';
import { comparison } from './comparison.ts';
import { validateMenu, icons } from './menu.ts';

async function inventory(c: Client) {
  const active = await state(c);
  // JSON projection is deliberately narrow. Never transfer section bodies to the picker.
  const items = (
    await c.query(
      `SELECT d.id,d.kind,d.version,d.source_key,d.archived_at,
 jsonb_build_object('position',draft->'position','slugs',draft->'slugs','pageSpec',draft->'pageSpec') draft,
 draft->'title' title,draft->'navigationTitle' short,draft->>'area' area,draft->>'template' template,draft->>'domain' family,
 CASE WHEN draft->>'domain'='model' THEN jsonb_build_object('domain','model','story',jsonb_build_object('articles',draft#>'{story,articles}'),'collections',draft->'collections','related',draft->'related','query',draft->'query','designerId',draft->'designerId','seriesId',draft->'seriesId','age',draft->'age','rank',draft->'rank','title',draft->'title') END model_anchors,
 draft->>'global' AS group_id,draft->>'rank' rank, coalesce(draft->'anchors','[]')||jsonb_path_query_array(draft,'$.**.sections[*].id')||jsonb_path_query_array(draft,'$.**.sections[*].aliases[*]') anchors,
 EXISTS(SELECT FROM content_refs WHERE source_id=d.id AND revision_id IS NULL AND issue IS NOT NULL)
 OR (draft ? 'pageSpec' AND ('' IN (draft#>>'{title,de}',draft#>>'{title,en}',draft#>>'{description,de}',draft#>>'{description,en}'))) problem,
 r.version live, o.payload->'slugs' published
 FROM content_items d LEFT JOIN release_members m ON m.document_id=d.id AND m.release_id=$1
 LEFT JOIN core_revisions r ON r.id=m.revision_id
 LEFT JOIN release_outputs o ON o.document_id=d.id AND o.release_id=$1 AND o.locale='de'
 WHERE d.kind IN ('page','catalog','post') OR d.kind='menu' AND (draft ? 'area' OR draft ? 'global') ORDER BY d.id`,
      [active.release_id]
    )
  ).rows;
  const claims = (await c.query('SELECT * FROM route_claims')).rows;
  const index = referenceIndex(items, claims);
  const shares = new Map(claims.filter((x) => x.namespace === 'go').map((x) => [x.document_id, x.path]));
  const pool = items
    .filter((x) => x.model_anchors && !x.archived_at)
    .map((x) => ({ ...x.model_anchors, id: x.id }));
  const rows = items.map(({ draft, model_anchors, ...x }) => ({
    ...x,
    rank: Number(x.rank),
    parent: draft.position?.parentId,
    home: draft.position?.home,
    path: index.paths.get(x.id),
    share: shares.get(x.id),
    anchors: [
      ...new Set([
        ...x.anchors,
        ...generatedAnchors(x.source_key, x.template, model_anchors, pool, x.id)
      ])
    ],
    problem: !!x.problem || (!x.area && !x.group_id && !index.paths.has(x.id))
  }));
  return { rows, index, active };
}
export async function outline(c: Client, p: URLSearchParams) {
  const { rows, index, active } = await inventory(c);
  if (p.has('url')) {
    const own = rows.find((x) => x.id === p.get('own') || x.source_key === p.get('own'));
    const raw = p.get('url')!;
    try {
      const href = parseLink(p.get('url'), index, p.get('lang') === 'en' ? 'en' : 'de', own?.id ?? '');
      return { href };
    } catch (e) {
      if (e instanceof AmbiguousLink) {
        return {
          candidates: e.choices.map((x) => x.id),
          anchor: decodeURIComponent(e.url.hash.slice(1)),
          query: [...e.url.searchParams]
        };
      }
      throw new ContentError(e instanceof ContentError ? e.message : 'Adresse und Protokoll prüfen');
    }
  }
  if (!p.has('id'))
    return {
      rows,
      icons,
      site: process.env.WEBSITE_ORIGIN,
      generation: active.generation,
      history: (
        await c.query('SELECT generation,release_id,reason FROM activations ORDER BY generation DESC')
      ).rows
    };
  const id = uuid.parse(p.get('id'));
  const item = (
    await c.query(
      "SELECT draft-'basis' draft,version FROM content_items WHERE id=$1 AND kind IN ('catalog','page','menu')",
      [id]
    )
  ).rows[0];
  if (item?.draft.global)
    item.active = (
      await c.query(
        "select locale,payload->'values' as vals from release_outputs where release_id=$1 and document_id=$2",
        [active.release_id, id]
      )
    ).rows;
  const incoming = (
    await c.query(
      `SELECT source_id,source_key,d.kind,source_version,locale,pointer,role,anchor,
 CASE WHEN revision_id IS NULL THEN 'Entwurf' WHEN EXISTS(SELECT FROM release_members m WHERE m.release_id=$1 AND m.revision_id=f.revision_id) THEN 'Aktiv' ELSE 'Historie' END status,
 CASE WHEN pointer LIKE '/sections/%' THEN (coalesce(r.snapshot,d.draft)#>>ARRAY['sections',split_part(pointer,'/',3),'id']) END section
 FROM content_refs f JOIN content_items d ON d.id=source_id LEFT JOIN core_revisions r ON r.id=f.revision_id
 WHERE target_id=$2 AND (revision_id IS NULL OR EXISTS (SELECT FROM release_members m JOIN activations USING(release_id) WHERE m.revision_id=f.revision_id)) ORDER BY status,source_key,locale,pointer`,
      [active.release_id, id]
    )
  ).rows;
  const paths = (
    await c.query(
      "SELECT namespace,path FROM route_claims WHERE document_id=$1 AND namespace<>'go' ORDER BY namespace,path",
      [id]
    )
  ).rows;
  return { ...item, incoming, paths, assets: await sectionAssets(c, item?.draft) };
}
export async function sectionAssets(c: Client, draft: unknown) {
  return (
    await c.query(
      `SELECT a.id,a.name,a.width,a.height,a.mime,i.draft->'meta'->'alt' AS defaults FROM file_access a JOIN content_items i ON i.id=a.media_id
 WHERE a.allowed AND a.id=ANY($1)`,
      [
        [...JSON.stringify(draft ?? {}).matchAll(/\/private\/([a-f0-9-]{36})/g)]
          .filter((m) => mediaPattern.test(m[0]))
          .map((m) => m[1])
      ]
    )
  ).rows;
}
const version = z.int().positive();
const pick = z.strictObject({ id: uuid, version, remove: z.boolean().optional() });
const pair = z.strictObject({ de: z.string(), en: z.string() });
const details = z.object({
  title: pair,
  description: pair,
  navigationTitle: pair.optional(),
  seoTitle: pair.optional(),
  hideSocial: z.boolean().optional(),
  seoDescription: pair.optional(),
  slugMode: z.object({ de: z.enum(['auto', 'manual']), en: z.enum(['auto', 'manual']) }).optional(),
  searchable: z.boolean(),
  indexable: z.boolean(),
  sitemap: z.boolean(),
  position: z.strictObject({
    slug: pair,
    home: z.boolean().optional(),
    parentId: uuid.optional(),
    explicit: pair.partial().optional(),
    kept: z.boolean().optional()
  }),
  sections: formats.page.shape.sections
});
function ancestors(items: Item[], x: Item) {
  let node = x;
  const visited = new Set([x.id]);
  while (!node.draft.position.home) {
    const parent = items.find((y) => y.id === node.draft.position.parentId);
    requireValue(
      parent && isPage(parent) && !(parent as Fields).archived_at,
      'Gültige Hauptposition wählen'
    );
    requireValue(!visited.has(parent.id), 'Zyklus im Seitenbaum');
    visited.add(parent.id);
    node = parent;
  }
  requireValue(
    !node.draft.position.parentId && node.kind === 'catalog' && node.source_key === 'home',
    'Startseite prüfen'
  );
}
function duplicate(value: Fields, from: string, to: string) {
  for (const [k, v] of Object.entries(value)) {
    if (k === 'targetId' && v === from && value.type === 'internal') value.targetId = to;
    else if (v && typeof v === 'object') duplicate(v, from, to);
  }
}
export async function edit(c: Client, q: Fields) {
  await c.query('SELECT pg_advisory_xact_lock(40404)');
  const active = await state(c);
  if (q.action === 'rollback')
    return { generation: await rollback(c, uuid.parse(q.release), String(q.generation)) };
  if (q.action === 'activate') return { generation: await activate(c, uuid.parse(q.release)) };
  if (q.generation !== undefined)
    requireValue(active.generation === q.generation, 'Versionskonflikt · Veröffentlichung geändert');
  if (q.action === 'prepare') {
    const selection = z.array(pick).nonempty().parse(q.selection);
    const missing = await c.query(
      `SELECT DISTINCT i.source_key, f.locale,f.pointer,f.role
 FROM release_members m JOIN content_refs f ON f.revision_id=m.revision_id JOIN content_items i ON i.id=m.document_id
 WHERE m.release_id=$1 AND f.target_id=ANY($2) AND NOT(f.source_id=ANY($3))`,
      [active.release_id, selection.filter((s) => s.remove).map((s) => s.id), selection.map((x) => x.id)]
    );
    requireValue(
      !missing.rowCount,
      'Rücknahme blockiert · Aktive Verwendungen gemeinsam ändern oder zurücknehmen · ' +
        missing.rows
          .map((x) => x.source_key + ' ' + x.locale + ' ' + x.role + ' ' + x.pointer)
          .join(' · ')
    );
    requireValue(
      (
        await c.query(
          "SELECT id FROM content_items WHERE id=ANY($1) AND (kind IN ('catalog','page','post','menu') OR (kind='object' AND draft ? 'domain') OR (kind IN ('scene','object') AND draft ? 'spatial'))",
          [selection.map((x) => x.id)]
        )
      ).rowCount === selection.length,
      'Auswahl prüfen'
    );
    requireValue(
      !(
        await c.query(
          "SELECT FROM content_items WHERE id=ANY($1) AND kind='menu' AND draft ? 'global'",
          [selection.filter((x) => x.remove).map((x) => x.id)]
        )
      ).rowCount,
      'Website-Gruppen müssen vollständig bleiben'
    );
    const release = await prepare(c, selection);
    return { release, ...(await comparison(c, active.release_id, release)) };
  }
  const docs: Item[] = (
    await c.query(
      "SELECT * FROM content_items WHERE kind IN ('catalog','page','post','menu') ORDER BY id FOR UPDATE"
    )
  ).rows;
  const claims = (await c.query('SELECT * FROM route_claims')).rows;
  const index = referenceIndex(docs, claims);
  const saved = async (x: Item) => {
    await reindex(c, x);
    return { id: x.id, version: x.version };
  };
  if (q.action === 'create') {
    const parent = docs.find((y) => y.id === q.parent);
    requireValue(parent && isPage(parent) && !(parent as Fields).archived_at, 'Elternseite wählen');
    const draft = {
      pageSpec: 1,
      template: 'standard',
      position: { parentId: parent.id, slug: trans() },
      rank: Date.now(),
      slugMode: trans('auto', 'auto'),
      title: trans(),
      description: trans(),
      searchable: true,
      sitemap: true,
      indexable: true,
      sections: []
    };
    return saved(await identity(c, 'page', 'page-' + randomUUID(), draft));
  }
  const item = docs.find((x) => x.id === q.id);
  requireValue(item && item.version === q.version, 'Versionskonflikt · Entwurf erneut laden');
  const d = item.draft;
  requireValue(!d.domain, 'Modell unter Sammlungen bearbeiten');
  if (item.kind === 'menu') {
    if (d.global) {
      requireValue(q.action === 'save', 'Website-Aktion prüfen');
      const next = verify({ ...d, values: q.draft.values, images: q.draft.images }, false);
      return saved(same(d, next) ? item : await change(c, item, next));
    }
    requireValue(q.action === 'save' && d.area, 'Menüaktion prüfen');
    const next = canonicalLinks({ area: d.area, items: q.draft.items }, item.id, index);
    validateMenu(next);
    return saved(await change(c, item, next));
  }
  requireValue(isPage(item) && d.pageSpec, 'Keine redaktionelle Seite');
  if (q.action === 'archive' || q.action === 'restore') {
    const archive = q.action === 'archive';
    if (archive) {
      requireValue(
        !d.position.home &&
          !(
            await c.query('SELECT FROM release_members WHERE release_id=$1 AND document_id=$2', [
              active.release_id,
              item.id
            ])
          ).rowCount,
        'Veröffentlichung zuerst zurücknehmen'
      );
      requireValue(
        !docs.some((x) => x.draft.position?.parentId === item.id && !(x as Fields).archived_at),
        'Kinder zuerst verschieben oder archivieren'
      );
    } else ancestors(docs, item);
    const row = await change(c, item, d);
    await c.query('UPDATE content_items SET archived_at=CASE WHEN $2 THEN now() END WHERE id=$1', [
      item.id,
      archive
    ]);
    return saved(row);
  }
  requireValue(!(item as Fields).archived_at, 'Seite wiederherstellen');
  if (q.action === 'sort') {
    const siblings = docs.filter(
      (x) => isPage(x) && x.draft.position.parentId === d.position.parentId && !(x as Fields).archived_at
    );
    const order = z.array(pick).parse(q.order);
    requireValue(
      !d.position.home &&
        order.length === siblings.length &&
        siblings.every((x) => order.some((o) => o.id === x.id && o.version === x.version)),
      'Versionskonflikt · Reihenfolge prüfen'
    );
    for (const [rank, o] of order.entries()) {
      const x = siblings.find((y) => y.id === o.id)!;
      if (x.draft.rank !== rank) {
        await saveRank(c, x, rank);
      }
    }
    return { id: item.id };
  }
  if (q.action === 'duplicate') {
    requireValue(d.template === 'standard', 'Nur Standardseiten duplizieren');
    const copy = structuredClone(d);
    delete copy.basis;
    copy.project = false;
    copy.rank = Date.now();
    copy.slugMode = trans('manual', 'manual');
    copy.position = { parentId: d.position.parentId, slug: trans() };
    const id = (await c.query('SELECT uuidv7() id')).rows[0].id;
    duplicate(copy, item.id, id);
    sectionKeys(copy.sections, true);
    for (const l of locales) {
      const base = d.position.slug[l] || slugFor(d.title[l]) || 'page';
      let n = 1,
        path;
      do {
        copy.position.slug[l] = base.slice(0, 100).replace(/-+$/, '') + '-' + ++n;
        path = [index.paths.get(d.position.parentId)?.[l], copy.position.slug[l]]
          .filter(Boolean)
          .join('/');
      } while (index.claims.has(l + ':' + path) || index.ambiguous?.has(l + ':' + path));
    }
    const key = 'page-' + randomUUID();
    const x = await identity(c, 'page', key, copy, 1, 2, 'page', {
      id,
      hash: digest(['page', 'page', key, copy, 1])
    });
    return saved(x);
  }
  requireValue(q.action === 'save', 'Aktion prüfen');
  const input = details.parse(q.draft);
  const next: Fields = { ...d, ...input };
  if (same(next, d) && !q.recalculate) return saved(item);
  const pos = next.position,
    prev = d.position;
  requireValue(!!pos.home === !!prev.home, 'Startseite ist geschützt');
  if (item.kind === 'catalog' && d.sectionSpec && slots[item.source_key])
    requireValue(same(pos, prev), 'Feste Website-Route für ' + item.source_key);
  if (d.template !== 'standard') {
    requireValue(same(pos, prev), 'Bestehende Spezialroute ist geschützt');
    next.sections = d.sections;
  }
  const moved = prev.parentId !== pos.parentId;
  if (moved && q.recalculate !== true) {
    const routes = await c.query(
      `SELECT locale,path FROM release_routes r JOIN activations a USING(release_id)
      WHERE document_id=$1 ORDER BY generation DESC LIMIT 2`,
      [item.id]
    );
    const prior =
      routes.rowCount === 2
        ? Object.fromEntries(routes.rows.map((r) => [r.locale, r.path]))
        : index.paths.get(item.id);
    requireValue(prior, 'Vor dem Verschieben Adresse festlegen oder neu berechnen');
    pos.explicit = prior;
    pos.kept = true;
  } else if (q.recalculate === true && prev.kept) {
    delete pos.explicit;
    delete pos.kept;
  }
  const first = !claims.some((x) => x.namespace === 'go' && x.document_id === item.id);
  for (const l of locales)
    if (next.slugMode?.[l] === 'auto') {
      if (first) pos.slug[l] = slugFor(next.title[l]);
      else {
        pos.slug[l] = prev.slug[l];
        next.slugMode[l] = 'manual';
      }
    }
  ancestors(docs, { ...item, draft: next });
  if (!same(next.sections, d.sections)) sectionKeys(next.sections);
  const clean = canonicalLinks(next, item.id, index);
  return saved(await change(c, item, clean));
}
async function saveRank(c: Client, x: Item, rank: number) {
  await reindex(c, await change(c, x, { ...x.draft, rank }));
}
