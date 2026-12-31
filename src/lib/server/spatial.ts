import type { Fields, Locale } from '../content.ts';
import { spatialIssue } from '../spatial.ts';
import { href, type Link, type Lookup } from '../routes.ts';
import { requireValue, type Item, type Edge } from './records.ts';
import type { Usage, AssetRow } from './posts.ts';
import type { Projection } from './projection.ts';

export function checkSpatial(item: Item) {
  const message = spatialIssue(item.draft);
  requireValue(
    !message && item.kind === item.draft.spatial,
    item.source_key + ' · ' + (message || 'Vertrag passt nicht')
  );
}

export function spatialEdges(
  item: Item,
  l: Locale,
  context: Lookup,
  docs: Map<string, Item>,
  assets: Map<string, AssetRow>,
  targets: Map<string, Map<string, Fields>>
) {
  const d = item.draft,
    edges: Edge[] = [];
  function visit(x: Fields, pointer: string) {
    if (!x || typeof x !== 'object') return;
    if (x.type === 'internal') {
      const ok = context.paths.has(x.targetId) && (!x.anchor || targets.get(x.targetId)?.has(x.anchor));
      edges.push({
        pointer,
        role: 'destination',
        locale: l,
        ...(ok ? { target: x.targetId, anchor: x.anchor } : { issue: 'Ziel oder Anker fehlt' })
      });
      return;
    }
    for (const [k, v] of Object.entries(x)) {
      const role = (
        { objectId: 'object', assetId: 'resource', modelId: 'model', pageId: 'page' } as Record<
          string,
          string
        >
      )[k];
      const path = pointer + '/' + k;
      if (role) {
        const t = docs.get(v);
        const ok =
          t &&
          (role === 'page'
            ? t.draft.pageSpec
            : role === 'model'
              ? t.draft.domain === 'model'
              : t.draft.spatial === role);
        edges.push({
          pointer: path,
          role,
          locale: l,
          ...(ok ? { target: v } : { issue: role + ' fehlt' })
        });
      } else if (!['de', 'en'].includes(k) || k === l) visit(v, path);
    }
  }
  visit(d, '');
  if (d.spatial === 'resource') {
    const a = assets.get(d.fileId);
    edges.push({
      pointer: '/fileId',
      role: d.role,
      locale: l,
      ...(a &&
      a.media_id === d.mediaId &&
      !a.blocked_at &&
      a.mime === d.mime &&
      a.digest === d.schemaHash
        ? { medium: d.mediaId, file: d.fileId }
        : { issue: 'Ressourcenfassung prüfen' })
    });
  }
  return { edges, files: [] as Usage[], resolved: d };
}

export function sparePose(items: Fields[]) {
  const used = new Set<string>(),
    small = new Set<string>();
  for (const p of items) {
    used.add(JSON.stringify(p.pose.position));
    small.add(JSON.stringify(p.pose.portrait?.position ?? p.pose.position));
  }
  for (let i = 0; ; i++) {
    const position = [0, 0, -0.02 - i * 0.52],
      portrait = { position: [0.11, 0, -0.076 - i * 0.52] };
    if (!used.has(JSON.stringify(position)) && !small.has(JSON.stringify(portrait.position)))
      return { position, portrait };
  }
}
export function composeSpatial(
  rows: Projection[],
  index: Lookup,
  lang: Locale,
  pinned = new Map<string, Fields>()
) {
  const scenes = rows.filter((o) => o.item.draft.spatial === 'scene');
  if (!scenes.length) return;
  const docs = new Map(rows.map((o) => [o.item.id, o]));
  const mapped = new Map(scenes.map((s) => [s.item.draft.pageId, s.item.draft]));
  requireValue(mapped.size === scenes.length, 'Mehrere Hauptszenen auf einer Seite');
  const ids = new Set<string>();
  for (const { item } of rows.filter((o) => o.item.draft.spatial === 'object')) {
    requireValue(!ids.has(item.draft.key), 'Technische Objekt-ID mehrfach vergeben');
    ids.add(item.draft.key);
  }
  const url = (t: Link) => href(lang, index.paths.get(t.targetId)![lang], t.query, t.anchor);
  const pages = new Map<string, Fields>();
  for (const s of scenes) {
    const d = s.item.draft,
      host = docs.get(d.pageId)!,
      doc = host.payload;
    requireValue(
      host.item.draft.sections?.some((x: Fields) => x._key === d.sectionKey && x.id === d.section),
      'Abschnitt fehlt · ' + d.section
    );
    const used = new Map<string, Usage>();
    function expand(x: any): any {
      if (x === null || typeof x !== 'object') return x;
      if (Array.isArray(x)) return x.map(expand);
      if (x.type === 'internal') return url(x);
      if (x.assetId) {
        const file = docs.get(x.assetId)?.item.draft;
        requireValue(file?.spatial === 'resource', 'Ressource fehlt');
        used.set(x.assetId, {
          file: file.fileId,
          medium: file.mediaId,
          role: file.role,
          pointer: '/spatial/' + x.assetId
        });
        const suffix =
          file.role !== 'environment'
            ? ''
            : file.mime === 'image/webp'
              ? '?format=.loghdr.webp'
              : '?format=.hdr';
        return process.env.ORIGIN + '/media/' + file.fileId + suffix;
      }
      return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, expand(v)]));
    }
    const config = expand(d.settings);
    const environmentFiles = [...used.values()].filter((f) => !['poster', 'gallery'].includes(f.role));
    if (d.profile === 'models')
      for (const row of rows.filter((x) => x.payload.model && x.item.draft.domain === 'model')) {
        row.payload.modelEnvironment = config.environment;
        row.payload.model.base.hdr = config.environment.hdr;
        row.files.push(...environmentFiles);
      }
    const scene: Fields = {
      ...config,
      kind: 'scene',
      id: d.key,
      title: d.title[lang],
      href: href(lang, index.paths.get(d.pageId)![lang]),
      camera: d.camera,
      portraitCamera: d.portraitCamera,
      compactCamera: d.compactCamera
    };
    const models: Fields[] = doc.models ?? [],
      taken = new Set<string>();
    const all: Fields[] = d.placements.map((p: Fields) => {
      const o = docs.get(p.objectId)!.item.draft;
      const dest = p.target === undefined ? o.target : p.target;
      const link = dest ? url(dest) : null;
      const data = expand(p.appearance?.[lang] ?? {});
      const name = o.name?.[lang] ?? data.title ?? o.title[lang];
      const pose = { ...o.defaults, ...p.pose };
      if (o.modelId) {
        const key = docs.get(o.modelId)!.payload.id;
        const model = models.find((m) => m.id === key);
        requireValue(model, 'Modell nicht in der Übersicht');
        taken.add(key);
        model.base.environmentOptions.placement = pose;
        return {
          key: p.key,
          model: key,
          pose,
          hidden: p.hidden,
          href: link,
          title: p.label?.[lang] ?? o.name?.[lang] ?? model.name
        };
      }
      const object: Fields = {
        ...data,
        id: o.key,
        title: name,
        kind: 'object',
        hdr: config.environment.hdr,
        geometry: expand(o.geometry)
      };
      if (data.bounds) {
        object.geometry = { ...object.geometry, bounds: data.bounds };
        delete object.bounds;
      }
      if (o.standardView) object.camera = o.standardView;
      if (p.detail) {
        const detail = dest && docs.get(dest.targetId)?.payload;
        requireValue(detail, 'Detailseite fehlt');
        object.href = link;
        object.environment = config.environment;
        object.description = detail.description;
        object.breadcrumbs = [{ label: doc.title, href: scene.href }, { label: detail.title }];
        object.environmentOptions = { ...object.environmentOptions, placement: pose };
      }
      const label = p.label?.[lang] ?? o.name?.[lang] ?? name;
      return {
        key: p.key,
        pose,
        hidden: p.hidden,
        render: { ...pose, id: p.key, object, href: link, label }
      };
    });
    if (d.profile === 'models') {
      const previous: Fields[] =
        pinned.get('last:' + host.item.id + ':' + lang)?.payload?.spatial?.scene?.placements ?? [];
      for (const m of models) {
        m.base.hdr = config.environment.hdr;
        if (taken.has(m.id)) continue;
        const old = previous.find((x) => x.model === m.id && x.proposal);
        if (!old) continue;
        const { id, href, model, title, proposal, ...pose } = old;
        taken.add(model);
        m.base.environmentOptions.placement = pose;
        all.push({ key: id, model, pose, href: m.href, proposal: true });
      }
    }
    // Reserve both projections independently of collection order, even before
    // an editor accepts a pose for an automatically added model.
    for (const m of [...models].sort((a, b) => a.id.localeCompare(b.id)))
      if (!taken.has(m.id)) {
        const next = { ...m.base.environmentOptions.placement, ...sparePose(all) };
        m.base.environmentOptions.placement = next;
        all.push({ key: m.id, model: m.id, pose: next, href: m.href, proposal: true });
      }
    const visible = all.filter((p) => !p.hidden);
    for (const p of visible) {
      const t = p.render?.transition;
      if (t?.type === 'shared-image') {
        const r = d.transitions.find(
          (x: Fields) => x.profile === 'photo' && x.trigger === p.key && x.enabled
        );
        if (!r) delete p.render.transition;
        else
          requireValue(
            t.target === r.target.anchor && r.shared[0] === t.mediaId && p.render.href === url(r.target),
            'Fotobindung prüfen'
          );
      }
    }
    requireValue(
      !d.placements.some((p: Fields) => p.detail && p.hidden),
      'Gebundene Detailansicht benötigt eine sichtbare Platzierung'
    );
    requireValue(
      new Set(visible.map((p) => p.key)).size === visible.length,
      'Doppelte Platzierung im Ergebnis'
    );
    scene.placements = visible.map(
      (p) =>
        p.render ?? {
          id: p.key,
          model: p.model,
          href: p.href,
          title: p.title,
          proposal: p.proposal,
          ...p.pose
        }
    );
    const surfaces = d.surfaces.map((win: Fields) => {
      const p = visible.find((p) => p.key === win.placementId),
        object = p && docs.get(d.placements.find((q: Fields) => q.key === p.key).objectId)?.item.draft;
      const resource = docs.get(object?.geometry?.low?.url?.assetId)?.item.draft;
      requireValue(
        resource?.materials.includes(win.target.material),
        'Fläche oder Material fehlt · ' + win.id
      );
      const { destination, ...parts } = win;
      return { ...parts, href: url(destination) };
    });
    const rules = d.transitions
      .filter((x: Fields) => x.enabled)
      .map((r: Fields) => {
        const target = mapped.get(r.target.targetId);
        if (r.profile === 'scene') {
          requireValue(target && target !== d, 'Zielszene fehlt');
          const active = (x: Fields) =>
            x.placements
              .filter((p: Fields) => !p.hidden)
              .map((p: Fields) => docs.get(p.objectId)!.item.draft.key);
          requireValue(
            r.shared.every((id: string) => active(d).includes(id) && active(target).includes(id)),
            'Gemeinsames Objekt fehlt · ' + r.key
          );
        } else if (['photo', 'detail'].includes(r.profile)) {
          const p = visible.find((p) => p.key === r.trigger);
          requireValue(
            p &&
              (p.render?.href ?? p.href) === url(r.target) &&
              (r.profile === 'detail'
                ? r.shared.includes(p.model ?? p.render?.object?.id)
                : p.render?.transition?.mediaId === r.shared[0]),
            'Platziertes Ziel fehlt · ' + r.key
          );
        } else
          requireValue(
            surfaces.some(
              (x: Fields) =>
                x.id === r.trigger &&
                x.href === url(r.target) &&
                x.profile === (r.profile === 'article' ? 'blog' : r.profile)
            ),
            'Portalziel fehlt · ' + r.key
          );
        const { target: _, ...rest } = r;
        return { ...rest, href: url(r.target) };
      });
    const space: Fields = {
      version: 1,
      key: d.section,
      profile: d.profile,
      scene,
      surfaces,
      rules,
      portal: expand(d.portal)
    };
    if (space.portal) {
      requireValue(
        space.portal.light?.length === 7 &&
          space.portal.dark?.length === 7 &&
          space.portal.depth?.length === 6 &&
          space.portal.projects?.length === 3,
        'Portalebenen und Projektfenster prüfen'
      );
      space.portal.projects = space.portal.projects.map(({ destination, ...w }: Fields) => ({
        ...w,
        href: destination
      }));
    }
    pages.set(d.pageId, space);
    doc.spatial = space;
    host.files.push(...used.values());
    s.files.push(...used.values());
    s.payload = { title: scene.title, key: d.key, section: d.section, profile: d.profile };
  }
  for (const s of scenes) {
    const d = s.item.draft,
      space = pages.get(d.pageId)!;
    for (const t of d.transitions.filter((t: Fields) => t.enabled && t.reverse)) {
      const other = docs.get(t.target.targetId)!.payload;
      if (t.profile === 'scene') {
        requireValue(
          other.spatial.rules.some((r: Fields) => r.profile === 'scene' && r.href === space.scene.href),
          'Rückweg fehlt · ' + t.key
        );
      } else if (['alpine', 'blog', 'photo', 'article'].includes(t.profile)) {
        other.returnStage = {
          scene: space.scene,
          surfaces: space.surfaces,
          portal: space.portal,
          rules: space.rules
        };
      }
    }
  }
}
