import { readFile, realpath } from 'node:fs/promises';
import { basename } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import sharp from 'sharp';
import { z } from 'zod';
import { type Fields } from '../content.ts';
import { safePath } from './domain-files.ts';
import { digest, requireValue, identity, referenceIndex, type Client, type Item } from './records.ts';
import { internal, parseLink, type Lookup } from '../routes.ts';
import { ingest } from './library.ts';
import { prepare, reindex, state, members } from './publication.ts';
import { checkSpatial } from './spatial.ts';

const record = z.record(z.string().regex(/^[a-z0-9-]+$/), z.record(z.string(), z.json()));
const source = z.strictObject({
  version: z.literal(1),
  files: z.record(
    z.string().regex(/^\/(assets|images)\/[a-zA-Z0-9_./-]+$/),
    z.string().regex(/^[a-f0-9]{64}$/)
  ),
  scenes: z.strictObject({ de: record, en: record }),
  pairs: z.array(z.tuple([z.string(), z.string()])),
  windows: z.array(z.record(z.string(), z.json())),
  portal: z.record(z.string(), z.json()).nullable()
});

function geo(data: Buffer) {
  requireValue(
    data.toString('ascii', 0, 4) === 'glTF' &&
      data.readUInt32LE(4) === 2 &&
      data.readUInt32LE(8) === data.length &&
      data.toString('ascii', 16, 20) === 'JSON',
    'GLB-Container ungültig'
  );
  const size = data.readUInt32LE(12);
  const root = JSON.parse(data.toString('utf8', 20, 20 + size));
  requireValue(
    root.asset.version === '2.0' &&
      root.meshes.length &&
      root.buffers.length === 1 &&
      !root.buffers[0].uri &&
      !root.images?.some((x: Fields) => x.uri) &&
      data.toString('ascii', 24 + size, 27 + size) === 'BIN' &&
      28 + size + data.readUInt32LE(20 + size) === data.length,
    'Unvollständige oder externe Geometrie'
  );
  const extensions: string[] = root.extensionsUsed ?? [];
  requireValue(!extensions.some((x) => /basisu|meshopt/i.test(x)), 'Nicht verfügbarer Decoder');
  return {
    materials: (root.materials ?? []).map((m: Fields) => m.name ?? ''),
    decoders: extensions.includes('KHR_draco_mesh_compression') ? ['draco'] : []
  };
}
async function inspectFile(root: string, path: string, hash: string) {
  const data = await readFile(await safePath(root, path));
  requireValue(
    createHash('sha256').update(data).digest('hex') === hash,
    path + ' · Prüfsumme abweichend'
  );
  let width = 0,
    height = 0,
    role = 'texture',
    mime: string,
    info: { materials: string[]; decoders: string[] } = { materials: [], decoders: [] };
  if (path.endsWith('.glb')) {
    mime = 'model/gltf-binary';
    role = 'geometry';
    info = geo(data);
  } else if (path.endsWith('.hdr')) {
    requireValue(/^#\?(RADIANCE|RGBE)/.test(data.toString('ascii', 0, 16)), 'HDR-Header prüfen');
    mime = 'image/vnd.radiance';
    role = 'environment';
  } else {
    const m = await sharp(data, { failOn: 'error' }).metadata();
    requireValue(['webp', 'png', 'jpeg'].includes(m.format), 'Texturformat prüfen');
    width = m.width;
    height = m.height;
    mime = 'image/' + m.format;
    role = path.endsWith('.loghdr.webp')
      ? 'environment'
      : path.includes('/heroes/')
        ? 'layer'
        : /(night|day|poster|desktop|portrait|tall)/.test(path)
          ? 'poster'
          : path.includes('/workshop/') && !/shade|wear|concrete/.test(path)
            ? 'gallery'
            : 'texture';
  }
  return {
    asset: { id: randomUUID(), name: basename(path), mime, width, height },
    data,
    digest: hash,
    facts: { ...info, role, mime, bytes: data.length }
  };
}
function protect(obj: Fields, checks: Map<string, Awaited<ReturnType<typeof inspectFile>>>) {
  const paths = new Set<string>();
  JSON.stringify(obj, (k, v) => {
    requireValue(
      !['__proto__', 'constructor', 'prototype', 'assetId', 'fileId'].includes(k),
      'Ungültiges Feld ' + k
    );
    if (typeof v === 'string') {
      requireValue(!/^\s*(?:javascript:|data:|file:|https?:|\/\/)/i.test(v), 'Externe Szene');
      if (/^\/(assets|images)\//.test(v)) {
        requireValue(checks.has(v), 'Datei fehlt · ' + v);
        paths.add(v);
      }
    }
    if (v?.format === 'glb') {
      const file = checks.get(v.url);
      requireValue(
        file && file.digest === v.revision && equal(file.facts.decoders, v.requirements?.decoders ?? []),
        'GLB-Fassung oder Decoder prüfen · ' + v.url
      );
    }
    return v;
  });
  requireValue(paths.size === checks.size, 'Nicht gebundene Dateien im Paket');
}
const pair = (de: string, en = de) => ({ de, en });
function neutral(value: unknown, other: unknown, refs: Lookup, owner: string) {
  if (value === undefined || value === null) {
    requireValue(value === other, 'Sprachabweichung beim Ziel');
    return value;
  }
  const a = parseLink(value, refs, 'de', owner),
    b = parseLink(other, refs, 'en', owner);
  requireValue(equal(a, b), 'Unterschiedliche Sprungziele · ' + value);
  return internal.parse(a);
}
function retry(path: string, hash: string) {
  const h = digest(['space/1', path, hash]);
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    '4' + h.slice(13, 16),
    'b' + h.slice(17, 20),
    h.slice(20, 32)
  ].join('-');
}
export async function ingestScenes(c: Client, path: string, root: string, signature?: string) {
  if (signature) await c.query('SELECT pg_advisory_xact_lock(40902)');
  const current = await state(c);
  const rows = await members(c, current.release_id),
    refs = referenceIndex(rows, (await c.query('SELECT * FROM route_claims')).rows);
  const raw = await readFile(path, 'utf8'),
    pack: Fields = source.parse(JSON.parse(raw)),
    hash = digest(pack);
  const inventory = (
    await c.query('SELECT id,version,source_key,origin,draft FROM content_items ORDER BY id')
  ).rows;
  // The private report identifies reviewed groups, never arbitrary release members.
  const sourceReceipt = process.env.STUDIO_PICTURE_RECEIPT;
  const receiptSelection = sourceReceipt
    ? z
        .object({
          changes: z.int().nonnegative(),
          uncertain: z.array(z.unknown()).length(0),
          selection: z.array(z.strictObject({ id: z.uuid(), version: z.int().positive() })),
          report: z.array(
            z.object({
              src: z.uuid(),
              dst: z.uuid(),
              role: z.enum(['small', 'thumbnail']),
              reason: z.string().optional().nullable()
            })
          )
        })
        .parse(JSON.parse((await readFile(sourceReceipt, 'utf8')).replace(/^\uFEFF/, '')))
    : undefined;
  const pictures = receiptSelection?.selection ?? [];
  requireValue(
    !receiptSelection || pictures.length === receiptSelection.changes,
    'Bildprotokoll unvollständig'
  );
  if (!inventory.some((x) => x.origin === 'spatial:scene')) {
    for (const picture of pictures) {
      const live = rows.find((x) => x.id === picture.id && x.kind === 'media');
      const next = inventory.find((x) => x.id === picture.id);
      requireValue(
        live && next?.version === picture.version,
        'Bildgruppe nicht mehr aktuell · ' + picture.id
      );
      const { variants = [], ...meta } = next.draft;
      const { variants: existing = [], ...original } = live.draft;
      requireValue(
        equal(meta, original) &&
          equal(existing, variants.slice(0, existing.length)) &&
          variants.length > existing.length,
        'Weitere Medienänderungen · ' + picture.id
      );
      for (const v of variants.slice(existing.length))
        requireValue(
          v.proof === 'model' &&
            receiptSelection?.report.some(
              (p) =>
                !p.reason &&
                p.src === v.source &&
                p.dst === v.file &&
                v.role === (p.role === 'small' ? 'width' : 'thumbnail')
            ),
          'Zuordnung prüfen · ' + picture.id
        );
    }
  }
  const working = digest([current, inventory, pictures]);
  const plan = digest([hash, working]);
  if (signature) requireValue(plan === signature, 'Plan veraltet · Quelle oder Arbeitsstand geändert');
  const resolve = (key: string) => {
    const t = rows.find((x) => x.kind === 'catalog' && x.source_key === key);
    requireValue(t, 'Seite fehlt · ' + key);
    return t;
  };
  const input = pack.scenes.de,
    keys = Object.keys(input);
  root = await realpath(root);
  const files = new Map<string, Awaited<ReturnType<typeof inspectFile>>>();
  for (const [key, value] of Object.entries(pack.files))
    files.set(key, await inspectFile(root, key, value as string));
  protect([pack.scenes, pack.portal], files);
  const list = keys.map((key) => {
    const doc = resolve(key),
      first = doc.draft.sections[0];
    requireValue(first?._key && first.id, 'Abschnitt fehlt · ' + key);
    return { key, section: first.id, version: doc.version, placements: input[key].placements.length };
  });
  const counts = {
    scenes: list,
    resources: files.size,
    pictureGroups: pictures.length,
    geometries: [...files.values()].filter((x) => x.facts.role === 'geometry').length,
    source: hash,
    working,
    signature: plan
  };
  const receipt = inventory.find((x) => x.origin === 'spatial:scene');
  if (receipt) {
    const receiptRow = (await c.query('SELECT * FROM spatial_import WHERE source=$1', [hash])).rows[0];
    if (receiptRow) {
      const changed = receiptRow.members.filter(
        (e: Fields) => inventory.find((x) => x.id === e.id)?.version !== e.version
      );
      return { ...counts, changes: 0, changed, candidate: receiptRow.release_id };
    }
    const conflicts = inventory
      .filter((x) => x.origin.startsWith('spatial:'))
      .map((x) => x.source_key + ' · V' + x.version);
    throw Error('Bestand weicht ab · ' + conflicts.join(', '));
  }
  const changes =
    pictures.length +
    files.size +
    keys.length +
    new Set(keys.flatMap((k) => input[k].placements.map((p: Fields) => p.object.id))).size;
  if (!signature) return { ...counts, changes };
  const created: Item[] = [],
    resources = new Map<string, string>(),
    objects = new Map<string, Item>();
  async function put(d: Fields) {
    const clean = JSON.parse(JSON.stringify(d));
    const x = await identity(c, d.spatial, d.key, clean, 1, 2, 'spatial:' + d.spatial);
    requireValue(equal(x.draft, clean), 'Importkonflikt · ' + d.key);
    checkSpatial(x);
    created.push(x);
    return x;
  }
  for (const [key, data] of files) {
    const stored = await ingest(c, data, retry(key, data.digest), undefined, {
      spec: { technical: true, size: data.data.length, ...data.facts }
    });
    const x = await put({
      spatial: 'resource',
      schema: 1,
      key,
      mediaId: stored.id,
      fileId: stored.file,
      schemaHash: data.digest,
      ...data.facts
    });
    resources.set(key, x.id);
  }
  function bind(x: Fields) {
    return JSON.parse(
      JSON.stringify(x, (_k, v) =>
        typeof v === 'string' && resources.has(v) ? { assetId: resources.get(v) } : v
      )
    );
  }
  function jump(key: string) {
    return { type: 'internal', targetId: resolve(key).id };
  }
  function rule(profile: string, trigger: string, target: Fields, shared: string[], reverse = false) {
    return {
      key: profile + '-' + trigger + '-' + target.targetId,
      profile,
      trigger,
      target,
      shared,
      reverse,
      fallback: 'link',
      enabled: true
    };
  }
  for (const key of keys) {
    const doc = resolve(key),
      first = doc.draft.sections[0],
      en = pack.scenes.en[key];
    const { kind, id, title, href, camera, portraitCamera, compactCamera, placements, ...settings } =
      input[key];
    const translated = { ...en };
    delete translated.title;
    delete translated.href;
    delete translated.placements;
    requireValue(
      equal(
        translated,
        JSON.parse(JSON.stringify({ kind, id, camera, portraitCamera, compactCamera, ...settings }))
      ) && en.placements.length === placements.length,
      'Sprachabweichung · ' + key
    );
    requireValue(neutral(href, en.href, refs, doc.id)?.targetId === doc.id, 'Szenenziel prüfen');
    const items: Fields[] = [],
      rules: Fields[] = [];
    for (const a of placements) {
      const b = en.placements.find((p: Fields) => p.id === a.id);
      const { id: key, href: dest, label, object, ...pose } = a;
      const { id: other, href: otherDest, label: otherLabel, object: peer, ...poseEn } = b;
      requireValue(
        equal(pose, poseEn) && object.id === peer.id && equal(object.geometry, peer.geometry),
        'Sprachabweichung · ' + key
      );
      const target = neutral(dest, otherDest, refs, doc.id);
      const appearance = ({
        geometry,
        id,
        kind,
        href,
        environment,
        environmentOptions,
        hdr,
        camera,
        description,
        breadcrumbs,
        ...v
      }: Fields) => {
        if (environmentOptions) {
          const { placement, ...others } = environmentOptions;
          v.environmentOptions = others;
        }
        if (environment)
          requireValue(equal(environment, settings.environment), 'Abweichende Objektumgebung');
        if (hdr) requireValue(hdr === settings.environment.hdr, 'Abweichendes HDR');
        delete v.model;
        return v;
      };
      const geometry = object.geometry && bind(object.geometry);
      let obj = objects.get(object.id);
      if (!obj) {
        const modelId = object.model ? resolve(object.id).id : undefined;
        obj = await put({
          schema: 1,
          spatial: 'object',
          key: object.id,
          title: pair(object.title, peer.title),
          target,
          geometry,
          modelId,
          standardView: object.camera
        });
        objects.set(object.id, obj);
      } else
        requireValue(
          equal(obj.draft.geometry?.low, geometry.low) && equal(obj.draft.geometry?.high, geometry.high),
          'Geometrie abweichend · ' + object.id
        );
      const detail = !!object.environmentOptions;
      const de = appearance(object),
        english = appearance(peer);
      if (object.camera) de.camera = english.camera = object.camera;
      if (object.geometry?.bounds) de.bounds = english.bounds = object.geometry.bounds;
      items.push({
        key,
        objectId: obj.id,
        pose,
        label: label && pair(label, otherLabel),
        appearance: bind({ de, en: english }),
        target: equal(target, obj.draft.target) ? undefined : target,
        detail
      });
      if (detail || object.model || pose.transition?.type === 'shared-image') {
        requireValue(target, 'Ziel fehlt · ' + key);
        if (detail || object.model) rules.push(rule('detail', key, target, [object.id], true));
        if (pose.transition?.type === 'shared-image')
          rules.push(rule('photo', key, target, [pose.transition.mediaId], true));
      }
    }
    for (const pair of pack.pairs) {
      if (!pair.includes(key)) continue;
      const other = pair.find((x: string) => x !== key);
      requireValue(other && input[other], 'Zielszene fehlt');
      const shared = placements
        .map((p: Fields) => p.object.id)
        .filter((v: string) => input[other].placements.some((p: Fields) => p.object.id === v));
      rules.push(rule('scene', 'navigation', jump(other), shared, true));
    }
    const surfaces =
      key === 'home'
        ? pack.windows.map(({ page, ...x }: Fields) => {
            const destination = jump(page);
            rules.push(rule(x.profile, x.id, destination, [x.placementId], true));
            if (x.profile === 'blog')
              rules.push(rule('article', x.id, destination, ['image', 'title', 'description'], true));
            return { ...x, destination };
          })
        : [];
    const extra =
      key === 'home' && pack.portal
        ? bind({
            ...pack.portal,
            projects: pack.portal.projects.map((v: Fields) => ({ ...v, destination: jump(v.id) }))
          })
        : undefined;
    await put({
      schema: 1,
      spatial: 'scene',
      key: id,
      title: pair(title, en.title),
      profile: key === 'career' ? 'career' : key === 'brick-design' ? 'models' : 'stage',
      pageId: doc.id,
      sectionKey: first._key,
      section: first.id,
      settings: bind(settings),
      camera,
      portraitCamera,
      compactCamera,
      placements: items,
      transitions: rules,
      surfaces,
      portal: extra
    });
  }
  const selection = [...pictures, ...created.map(({ id, version }) => ({ id, version }))];
  await reindex(c);
  const candidate = await prepare(c, selection);
  await c.query('INSERT INTO spatial_import VALUES ($1,$2,$3,$4)', [
    hash,
    working,
    JSON.stringify(selection),
    candidate
  ]);
  return { ...counts, changes, candidate };
}
