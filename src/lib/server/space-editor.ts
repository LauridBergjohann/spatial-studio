import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual as same } from 'node:util';
import { z } from 'zod';
import type { Fields } from '../content.ts';
import { overlap, spatialIssue } from '../spatial.ts';
import { change, freeze, identity, requireValue, uuid, type Client, type Item } from './records.ts';
import { reindex } from './publication.ts';
import { outline } from './structure.ts';
import { checkSpatial } from './spatial.ts';

const label = (t: string) => ({ de: t, en: t });
const jump = (targetId: string) => ({ type: 'internal', targetId });
const current = async (c: Client, id: string, version: number) => {
  const d: Item = (
    await c.query('SELECT * FROM content_items WHERE id=$1 AND archived_at IS NULL FOR UPDATE', [
      uuid.parse(id)
    ])
  ).rows[0];
  requireValue(d?.version === version, 'Versionskonflikt · Stand neu laden und Änderungen vergleichen');
  return d;
};
export async function room(c: Client, params: URLSearchParams) {
  await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  if (params.has('history')) {
    const id = uuid.parse(params.get('history'));
    return {
      versions: (
        await c.query(
          "SELECT version,snapshot FROM core_revisions WHERE document_id=$1 AND snapshot->>'spatial' IN ('object','scene') ORDER BY version DESC LIMIT 20",
          [id]
        )
      ).rows
    };
  }
  const index = await outline(c, new URLSearchParams());
  const docs = (
    await c.query(
      `SELECT d.id,d.kind,d.version,d.source_key,d.draft,r.version live
 FROM content_items d LEFT JOIN release_members m ON m.document_id=d.id AND m.release_id=(SELECT release_id FROM activations WHERE generation=$1)
 LEFT JOIN core_revisions r ON r.id=m.revision_id
 WHERE d.draft ? 'spatial' AND d.archived_at IS NULL ORDER BY d.source_key`,
      [index.generation]
    )
  ).rows;
  const slots = (
    await c.query(`SELECT d.id,s->>'id' section,s->>'_key' key FROM content_items d, jsonb_array_elements(d.draft->'sections') WITH ORDINALITY AS section(s,n)
 WHERE n=1 AND d.archived_at IS NULL AND d.draft->>'template'='standard' AND d.kind='page' AND s ? '_key'`)
  ).rows;
  const models = (
    await c.query(`SELECT d.id,d.source_key, d.draft->'title' title,d.version, k.draft#>'{base,geometry,low}' resource, k.draft#>>'{files,low,fileId}' file,
 k.draft#>>'{files,scene,fileId}' preview, k.draft->'scene' miniature FROM content_items d JOIN content_items k ON d.draft->>'kitId'=k.id::text
 WHERE d.draft->>'domain'='model' AND d.archived_at IS NULL`)
  ).rows;
  const proposals = (
    await c.query(
      `SELECT entry,model.id FROM release_outputs o JOIN activations a USING(release_id) CROSS JOIN LATERAL jsonb_array_elements(o.payload#>'{spatial,scene,placements}') entry
 JOIN content_items model ON model.source_key=entry->>'model' AND model.draft->>'domain'='model'
 WHERE a.generation=$1 AND o.locale='de' AND entry->>'proposal'='true'`,
      [index.generation]
    )
  ).rows;
  return { ...index, docs, slots, models, proposals };
}
function protectedParts(d: Fields, previous: Fields) {
  const stable = (k: string) => requireValue(same(d[k], previous[k]), 'Geschützte Eigenschaft · ' + k);
  for (const key of ['schema', 'spatial', 'key']) stable(key);
  if (d.spatial === 'object') {
    for (const key of ['title', 'geometry', 'modelId', 'standardView']) stable(key);
    return;
  }
  requireValue(d.spatial === 'scene', 'Nur Szenen und Objekte bearbeiten');
  for (const key of ['pageId', 'section', 'sectionKey', 'profile', 'settings', 'surfaces', 'portal'])
    stable(key);
  for (const k of ['camera', 'portraitCamera', 'compactCamera']) {
    const extra = ({ position, target, fov, minAspect, orbit, ...rest }: Fields) => rest;
    const cam = d[k];
    if (!cam) continue;
    const prev = previous[k] ?? previous.camera;
    requireValue(
      same(extra(cam), extra(prev)) || same(extra(cam), extra(previous.camera)),
      'Kameraprofil prüfen'
    );
    if (cam.orbit)
      requireValue(
        Object.keys(cam.orbit).every(
          (o) =>
            ['yaw', 'pitch', 'pan', 'maxZoom', 'previewYaw', 'previewPitch'].includes(o) &&
            Number.isFinite(cam.orbit[o])
        ),
        'Orbit prüfen'
      );
  }
  for (const p of d.placements) {
    const before = previous.placements.find((v: Fields) => v.key === p.key);
    const old = before?.objectId === p.objectId ? before : undefined;
    requireValue(
      same(p.appearance, old?.appearance) &&
        p.detail === old?.detail &&
        same(p.pose.transition, old?.pose.transition) &&
        same(p.pose.taskLight, old?.pose.taskLight),
      'Platzierungsprofil prüfen · ' + p.key
    );
  }
  // Screen materials and HTML targets are adapter contracts. Enabling or
  // disabling is editorial. A changed mapping requires a compatible adapter.
  for (const rule of d.transitions.filter((t: Fields) => t.profile !== 'scene')) {
    const prev = previous.transitions.find((t: Fields) => t.key === rule.key);
    const { enabled, reverse, ...rest } = rule;
    requireValue(
      prev && same({ ...rest, enabled: prev.enabled, reverse: prev.reverse }, prev),
      'Profilbindung prüfen · ' + rule.key
    );
  }
  for (const t of previous.transitions.filter((t: Fields) => t.profile !== 'scene')) {
    requireValue(
      d.transitions.some((v: Fields) => v.key === t.key && v.profile === t.profile),
      'Gebundene Regel deaktivieren statt entfernen'
    );
  }
}
async function validate(c: Client, item: Item) {
  checkSpatial(item);
  await freeze(c, item);
  await reindex(c, item);
  const bad = (
    await c.query(
      'SELECT pointer,issue FROM content_refs WHERE source_id=$1 AND revision_id IS NULL AND issue IS NOT NULL LIMIT 1',
      [item.id]
    )
  ).rows[0];
  requireValue(!bad, bad?.pointer + ' · ' + bad?.issue);
}
export async function writeRoom(c: Client, q: Fields) {
  await c.query('SELECT pg_advisory_xact_lock(40404)');
  const get = (id: string) =>
    c
      .query('SELECT * FROM content_items WHERE id=$1 AND archived_at IS NULL', [uuid.parse(id)])
      .then((r) => r.rows[0] as Item);
  const checks: Item[] = [];
  if (q.action === 'new') {
    const host = await current(c, q.page, q.pageVersion),
      source = (await current(c, q.template, q.version)).draft;
    const first = host.draft.sections?.[0];
    requireValue(
      host.kind === 'page' &&
        host.draft.template === 'standard' &&
        first?._key &&
        source.spatial === 'scene',
      'Standardseite mit erstem Abschnitt wählen'
    );
    requireValue(
      !(
        await c.query(
          "SELECT FROM content_items WHERE draft->>'spatial'='scene' AND draft->>'pageId'=$1",
          [host.id]
        )
      ).rowCount,
      'Seite bereits belegt'
    );
    const obj = await get(q.objectId);
    requireValue(obj?.draft.spatial === 'object' && !obj.draft.modelId, 'Objekt wählen');
    const key = 'scene-' + randomUUID();
    const { transition, taskLight, shadowTile, contacts, ...defaultPose } = source.placements.find(
      (p: Fields) => p.objectId === obj.id
    )?.pose ?? { position: [0, 0, 0] };
    const d = {
      schema: 1,
      spatial: 'scene',
      key,
      title: label(q.title),
      section: first.id,
      sectionKey: first._key,
      pageId: host.id,
      profile: 'stage',
      settings: source.settings,
      camera: source.camera,
      portraitCamera: source.portraitCamera,
      compactCamera: source.compactCamera,
      placements: [
        {
          key: randomUUID(),
          objectId: obj.id,
          pose: defaultPose
        }
      ],
      transitions: [],
      surfaces: []
    };
    checks.push(await identity(c, 'scene', key, d, 1, 2, 'spatial:scene'));
  } else if (q.action === 'object') {
    const a = await get(q.geometry);
    requireValue(a?.draft.spatial === 'resource' && a.draft.role === 'geometry', 'Geometrie wählen');
    const existing = (
      await c.query(
        `SELECT item->'requirements' requirements FROM content_items i
     CROSS JOIN LATERAL jsonb_each(i.draft->'geometry') as geom(name,item) WHERE i.draft->>'spatial'='object'
      AND item#>>'{url,assetId}'=$1 LIMIT 1`,
        [a.id]
      )
    ).rows[0];
    const key = 'object-' + randomUUID(),
      ref = {
        format: 'glb',
        revision: a.draft.schemaHash,
        url: { assetId: a.id },
        requirements: existing?.requirements ?? { decoders: a.draft.decoders }
      };
    checks.push(
      await identity(
        c,
        'object',
        key,
        { schema: 1, spatial: 'object', key, title: label(q.title), geometry: { low: ref, high: ref } },
        1,
        2,
        'spatial:object'
      )
    );
  } else if (q.action === 'adopt') {
    const grid = await current(c, q.id, q.version),
      m = await current(c, q.model, q.modelVersion);
    requireValue(
      grid.draft.profile === 'models' && m.draft.domain === 'model',
      'Modellübersicht prüfen'
    );
    const p = (
      await c.query(
        `SELECT entry FROM release_outputs o JOIN activations a USING(release_id) JOIN active_release USING(generation)
 CROSS JOIN LATERAL jsonb_array_elements(o.payload#>'{spatial,scene,placements}') entry
 WHERE o.document_id=$1 AND o.locale='de' AND entry->>'proposal'='true' AND entry->>'model'=$2`,
        [grid.draft.pageId, m.source_key]
      )
    ).rows[0]?.entry;
    requireValue(p, 'Vorschlag nicht mehr aktiv');
    const { id, href, model, title, proposal, ...pose } = p;
    const o = await identity(
      c,
      'object',
      m.source_key,
      {
        schema: 1,
        spatial: 'object',
        key: m.source_key,
        title: m.draft.title,
        target: jump(m.id),
        modelId: m.id
      },
      1,
      2,
      'spatial:object'
    );
    requireValue(o.draft.modelId === m.id, 'Modell-ID vergeben');
    const s = grid.draft;
    s.placements.push({ key: id, objectId: o.id, pose });
    s.transitions.push({
      key: randomUUID(),
      profile: 'detail',
      trigger: id,
      target: jump(m.id),
      shared: [m.source_key],
      enabled: true,
      reverse: true,
      fallback: 'link'
    });
    checks.push(await change(c, grid, s), o);
  } else {
    requireValue(q.action === 'save', 'Aktion prüfen');
    const edits = z
      .array(
        z.strictObject({ id: uuid, version: z.int().positive(), draft: z.record(z.string(), z.any()) })
      )
      .min(1)
      .max(64)
      .parse(q.edits);
    for (const e of edits) {
      const old = await current(c, e.id, e.version);
      requireValue(['scene', 'object'].includes(old.draft.spatial), 'Dokumenttyp prüfen');
      const msg = spatialIssue(e.draft);
      requireValue(!msg, msg);
      protectedParts(e.draft, old.draft);
      if (!same(e.draft, old.draft)) {
        await freeze(c, old);
        checks.push(await change(c, old, e.draft));
      }
    }
  }
  for (const item of checks) await validate(c, item);
  return {
    id: checks[0]?.id,
    saved: checks.map(({ id, version }) => ({ id, version })),
    notes: checks.flatMap((r) => overlap(r.draft))
  };
}
