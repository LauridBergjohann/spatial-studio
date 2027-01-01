import { attachImages } from './pictures.ts';
import { selectModels } from '../model-query.ts';
import { domainEdges, composeModels } from './domain-output.ts';
import { checkDomain } from './domain-store.ts';
import { interpolate } from '../website.ts';
import { verify, settings, mediaControls } from './website.ts';
import { markdown } from './markdown.ts';
import { generatedAnchors } from '../slots.ts';
import { predecessor } from '../section-keys.ts';
import { randomBytes } from 'node:crypto';
import {
  withDefaults,
  locales,
  localize,
  mediaPattern,
  ContentError,
  type Locale,
  type Fields,
  type Text
} from '../content.ts';
import {
  claim,
  href,
  parseLink,
  tree,
  validatePath,
  problem,
  type Address,
  type Lookup,
  type Position
} from '../routes.ts';
import { menuOutput, validateMenu } from './menu.ts';
import { pageOutput, detailSections } from './page-output.ts';
import {
  isPage,
  original,
  formats,
  fileRef,
  lookup,
  requireValue,
  type Item,
  type Edge
} from './records.ts';
import { postOutput, type AssetRow, type Usage } from './posts.ts';

import { checkSpatial, spatialEdges, composeSpatial } from './spatial.ts';
import { checkDetails } from '../detail.ts';
import { collectionOutput } from './collection-output.ts';
export type Projection = {
  item: Item;
  locale: Locale;
  payload: Fields;
  files: Usage[];
  date?: string;
  search?: string;
  mime?: string;
};
export function shareKey() {
  return randomBytes(8).toString('base64url').slice(0, 10);
}
function anchors(d: Item, pool: Fields[]) {
  const map = new Map<string, Fields>();
  const add = (id: string, v: Fields) => {
    requireValue(!map.has(id), d.source_key + ' · Anker doppelt ' + id);
    map.set(id, v);
  };
  function walk(list: Fields[]) {
    for (const v of list) {
      add(v.id, v);
      if (v.aliases !== undefined)
        requireValue(
          Array.isArray(v.aliases) &&
            v.aliases.every(
              (a: unknown) => typeof a === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(a)
            ),
          'Ungültige Anker-Aliasse ' + v.id
        );
      for (const alias of v.aliases ?? []) add(alias, v);
      if (v.type === 'grid') for (const block of v.blocks) walk(block.sections);
    }
  }
  walk(d.draft.sections ?? []);
  for (const id of [
    ...(d.draft.anchors ?? []),
    ...generatedAnchors(d.source_key, d.draft.template, d.draft, pool, d.id)
  ])
    add(id, { id });
  return map;
}

export function addresses(items: Item[], prior: Address[], history: Address[] = [], key = shareKey) {
  const refs = lookup(items, prior),
    paths = refs.paths;
  const positions = new Map<string, Position>();
  for (const d of items) {
    requireValue([1, 2].includes(d.format), 'Unbekanntes Format ' + d.source_key);
    if (d.kind !== 'post') {
      if (d.kind === 'menu' && d.draft.area) validateMenu(d.draft);
      if (d.kind === 'menu' && d.draft.global) verify(d.draft);
      if (d.draft.spatial) checkSpatial(d);
      if (d.draft.domain === 'model' || d.origin === 'collection-entry') checkDetails(d.draft);
      if (d.draft.domain) checkDomain(d);
      const result =
        d.draft.spatial ||
        (d.kind === 'object' && (d.draft.domain || d.origin === 'collection-entry')) ||
        (d.kind === 'menu' && (d.draft.area || d.draft.global))
          ? { success: true, error: undefined }
          : formats[d.kind].safeParse(original(d));
      requireValue(
        result.success,
        d.source_key + ' · ' + result.error?.issues.map((i) => i.path.join('/')).join(', ')
      );
    }
    if (isPage(d)) positions.set(d.id, d.draft.position);
    if (d.kind === 'catalog') {
      const source = original(d);
      for (const path of Object.values(source.slugs as Text))
        validatePath(path, d.source_key === 'home');
      for (const path of new Set<string>([...Object.values(source.slugs as Text), ...source.aliases]))
        history.push({ namespace: 'neutral', path, document_id: d.id, source: 'catalog' });
      for (const path of source.aliases)
        for (const namespace of locales)
          history.push({ namespace, path, document_id: d.id, source: 'previousSlugs' });
    }
    if (d.kind === 'post')
      for (const l of locales) {
        const path = d.draft.slugs[l];
        requireValue(/^blog\//.test(path) && !problem(path.slice(5)), l + ' · Ungültiger Blog-Slug');
        validatePath(path);
      }
  }
  const crumbs = tree(
    positions,
    paths,
    items.find((d) => d.kind === 'catalog' && d.source_key === 'blog')?.id
  );
  const shares = new Map<string, string>(),
    proposed = new Map<string, Address>();
  const put = (a: Address) => {
    claim(refs.claims, a);
    proposed.set(a.namespace + ':' + a.path, a);
  };
  for (const a of prior) if (a.namespace === 'go') shares.set(a.document_id, a.path);
  for (const h of history) {
    if (h.namespace === 'go') {
      requireValue(
        /^[A-Za-z0-9_-]{10}$/.test(h.path) && !shares.has(h.document_id),
        'Ungültige Schlüsselzuordnung'
      );
      shares.set(h.document_id, h.path);
    } else validatePath(h.path, h.path === '');
    put(h);
  }
  for (const [id, p] of paths) {
    for (const l of locales) put({ namespace: l, path: p[l], document_id: id, source: 'canonical' });
    let code = shares.get(id);
    for (let i = 0; !code && i < 16; i++) {
      const val = key();
      if (!refs.claims.has('go:' + val)) code = val;
    }
    requireValue(code, 'Schlüsselkollision · erneut vorbereiten');
    put({ namespace: 'go', path: code, document_id: id, source: 'permalink' });
    shares.set(id, code);
  }
  return { refs, claims: [...proposed.values()], shares, crumbs };
}
const escapePart = (name: string) => name.replaceAll('~', '~0').replaceAll('/', '~1');
export function inspect(
  item: Item,
  l: Locale,
  context: Lookup,
  items: Map<string, Item>,
  assets: Map<string, AssetRow>,
  targets: Map<string, Map<string, Fields>>
) {
  if (item.draft.spatial) return spatialEdges(item, l, context, items, assets, targets);

  const edges: Edge[] = [],
    files: Usage[] = [];
  const issue = (pointer: string, role: string, message: string) =>
    edges.push({ locale: l, pointer, role, issue: message });
  function target(id: string, p: string, role: string, kind?: string, anchor?: string) {
    const doc = items.get(id);
    if (
      !doc ||
      (kind && (kind === 'page' ? !isPage(doc) : doc.kind !== kind)) ||
      (!kind && !context.paths.has(id)) ||
      (anchor && !targets.get(id)?.has(anchor))
    ) {
      issue(p, role, (doc?.source_key ?? id) + (anchor ? '#' + anchor : ''));
      return;
    }
    edges.push({ pointer: p, locale: l, role, target: id, anchor });
    return doc;
  }
  function asset(file: string, p: string, role: string, media?: string, inherited = false) {
    const a = assets.get(file);
    if (!a || a.blocked_at || !a.media_id || (media && a.media_id !== media)) {
      issue(p, role, 'Datei fehlt, gesperrt oder falsch zugeordnet');
      return;
    }
    if (!inherited) edges.push({ pointer: p, locale: l, role, file, medium: a.media_id });
    files.push({ pointer: p, role, file, medium: a.media_id });
  }
  function walk(obj: any, p: string, owner?: Fields): any {
    if (Array.isArray(obj)) return obj.map((v, i) => walk(v, p + '/' + i, owner));
    if (!obj || typeof obj !== 'object') return obj;
    if (obj.type === 'embed' || obj.type === 'stage') {
      target(
        obj.targetId ?? obj.sceneId,
        p + (obj.type === 'stage' ? '/sceneId' : '/targetId'),
        'embed',
        obj.type === 'stage' ? 'scene' : 'page'
      );
    }
    if ('fileId' in obj && item.kind !== 'media') {
      const pair = fileRef.safeParse(obj);
      if (!pair.success) issue(p, 'file', 'Medienpaar ungültig');
      else asset(obj.fileId, p, p.split('/').at(-1)!, obj.mediaId);
      return obj;
    }
    const result: Fields = Object.create(null);
    let linked: Item | undefined;
    for (const [name, value] of Object.entries(obj)) {
      const pointer = p + '/' + escapePart(name);
      if (
        name === '_alternatives' ||
        (obj.type === 'cardGrid' && obj.modelQuery && (name === 'modelQuery' || name === 'list'))
      ) {
        if (name === 'list' || name === '_alternatives') {
          // A dormant card is stored, but never a delivery entitlement.
          function retain(v: unknown, path: string) {
            if (v && typeof v === 'object')
              for (const [k, x] of Object.entries(v)) retain(x, path + '/' + escapePart(k));
            const file = typeof v === 'string' && mediaPattern.exec(v)?.[1];
            if (file && assets.get(file)?.media_id)
              edges.push({
                pointer: path,
                locale: l,
                role: 'retained',
                file,
                medium: assets.get(file)!.media_id
              });
          }
          retain(value, pointer);
          continue;
        }
        try {
          if (obj.modelQuery.name === 'similar') throw Error('Empfehlungen benötigen ein Modell');
          if (obj.modelQuery.name === 'series') {
            const series = items.get(obj.modelQuery.seriesId);
            if (!series || series.draft.domain !== 'series') throw Error('Serie fehlt');
            edges.push({ pointer, role: 'series', locale: l, target: series.id });
          }
          const found = selectModels(
            [...items.values()]
              .filter((x) => x.draft.domain === 'model')
              .map((x) => ({ id: x.id, ...x.draft })),
            l,
            obj.modelQuery
          );
          result.list = found.map((x) => ({
            id: items.get(x.id)!.source_key,
            title: x.title[l],
            description: x.description[l],
            image: { src: x.poster, alt: x.title[l] },
            href: href(l, context.paths.get(x.id)![l])
          }));
        } catch (e) {
          issue(pointer, 'query', (e as Error).message);
        }
        continue;
      }
      if (
        name === 'body' &&
        typeof value === 'string' &&
        obj.format !== 'text' &&
        (item.kind === 'post' || item.draft.pageSpec)
      ) {
        try {
          result.body = markdown(value, (url, n) => {
            const a = walk({ href: url }, pointer + '/' + n);
            return a.href ?? url;
          });
        } catch (e) {
          issue(pointer, 'markdown', (e as Error).message);
        }
        continue;
      }
      if (name === 'href') {
        try {
          const link = parseLink(value, context, l, item.id);
          if (typeof link === 'string') {
            result.href = link;
            continue;
          }
          linked = target(
            link.targetId,
            pointer,
            item.draft.area ? 'menu' : 'link',
            undefined,
            link.anchor
          );
          if (!linked) continue;
          const block = link.anchor ? targets.get(link.targetId)?.get(link.anchor) : undefined;
          result.href = href(l, context.paths.get(link.targetId)![l], link.query, block?.id);
          if (owner && link.anchor && !owner.media && !owner.image && block?.preview) {
            const file = localize(block.preview, l);
            asset(file.fileId, pointer, 'preview', file.mediaId, true);
            result.preview = file;
          } else if (
            owner &&
            link.anchor &&
            !owner.media &&
            !owner.image &&
            block?.media?.kind === 'document'
          ) {
            const title = localize(block.title, l);
            result.preview = {
              kind: 'document',
              document: {
                pages: localize(block.media.document.pages, l),
                label: interpolate(
                  [...items.values()].find((x) => x.draft.global === 'components')?.draft.values[
                    'media.publication'
                  ]?.[l] ??
                    (l === 'de' ? 'Zur Veröffentlichung „{title}“' : 'View publication “{title}”'),
                  { title }
                ),
                href: result.href,
                variant: 'compact',
                mode: 'enter'
              }
            };
          }
        } catch (e) {
          issue(
            pointer,
            'link',
            e instanceof ContentError ? e.message : 'Ungültiges oder unbekanntes Linkziel'
          );
        }
        continue;
      }
      if (
        typeof value === 'string' &&
        ['src', 'srcDark', 'poster', 'sourcePdf', 'downloadFile'].includes(name)
      ) {
        const file = mediaPattern.exec(value)?.[1];
        if (file) {
          if (
            (name === 'sourcePdf' || name === 'downloadFile') &&
            assets.get(file)?.mime !== 'application/pdf'
          )
            issue(pointer, 'pdf', 'PDF erwartet');
          else asset(file, pointer, name);
        }
      }
      if (name === 'resourceId') target(String(value), pointer, 'embed', 'resource');
      if (name === 'objectId') target(String(value), pointer, 'embed', 'object');
      if (name === 'parentId') target(String(value), pointer, 'parent', 'page');
      if (name === 'teaserFrom' || name === 'projectIds') {
        const list = name === 'projectIds' ? (value as string[]) : [value as string];
        list.forEach((v, i) => {
          const path = pointer + (name === 'projectIds' ? '/' + i : '');
          const t = target(context.keys.get(v) ?? v, path, name, 'catalog');
          if (t?.draft.pageSpec && !t.draft.project) issue(path, 'project', 'Kein Projekt');
          if (t && name === 'teaserFrom') {
            const video =
              t.draft.template === 'standard'
                ? localize(t.draft.sections, l)?.find((s: Fields) => s.type === 'hero')?.video?.src
                : original(t).hero;
            if (!video) issue(path, 'video', t.source_key + ' · Hero-Video fehlt');
          }
        });
      }
      result[name] = walk(value, pointer, name === 'action' && p.includes('/events/') ? obj : undefined);
    }
    if (obj.type === 'cardGrid' && obj.modelQuery && !result.list?.length)
      return {
        id: obj.id,
        title: obj.title,
        type: 'richText',
        body: l === 'de' ? 'Noch keine Modelle.' : 'No models yet.',
        format: 'text'
      };
    if (linked && result.labelMode === 'auto') {
      const text = linked.draft.title?.[l];
      if (!text) issue(p + '/href', 'label', 'Zieltitel fehlt');
      else if (obj.type === 'link' || 'text' in obj) result.text = text;
      else result.label = text;
    }
    if (linked && item.draft.area) {
      result.technicalId = linked.source_key;
      result.label =
        result.label?.trim() || linked.draft.navigationTitle?.[l] || linked.draft.title?.[l];
    }
    if (result.action?.preview) {
      result.media = result.action.preview;
      delete result.action.preview;
    }
    return result;
  }
  // Reuse the page link and media resolver only for typed content. Custom
  // attribute values (including strings resembling file paths) are never links.
  if (item.draft.domain || item.origin === 'collection-entry') {
    const domain = item.draft.domain
      ? domainEdges(item, l, items, assets)
      : { edges: [], resolved: {} as Fields };
    const sections = walk(localize(item.draft.sections ?? [], l), '/sections');
    return { edges: [...domain.edges, ...edges], files, resolved: { ...domain.resolved, sections } };
  }
  const localized = localize(item.draft, l);
  // The blog validator still expects both language maps. Only rewrite nested links.
  if (item.draft.pageSpec) delete localized.basis;
  const resolved = walk(localized, '');
  return { edges, files, resolved };
}
export function collect(
  items: Item[],
  index: Lookup,
  assets: Map<string, AssetRow>,
  sources = items,
  drafts = false
) {
  const docs = new Map(items.map((d) => [d.id, d])),
    targets = new Map<string, Map<string, Fields>>();
  const pool = items
    .filter((x) => x.draft.domain === 'model' && !(x as Fields).archived_at)
    .map((x) => ({ ...x.draft, id: x.id }));
  for (const d of items) {
    try {
      targets.set(d.id, anchors(d, pool));
    } catch (e) {
      if (!drafts) throw e;
      targets.set(d.id, new Map());
    }
  }
  return sources.map((item) => ({
    item,
    read: locales.map((l) => ({ l, ...inspect(item, l, index, docs, assets, targets) }))
  }));
}
// Compare by stable section ID and relative field, not by a mutable list offset.
function preserveDefaults(
  doc: Fields,
  raw: Fields,
  previous: Fields,
  lang: Locale,
  assets: Map<string, AssetRow>
) {
  const before = localize(previous.snapshot, lang);
  const usage = new Map<string, [Fields, Fields] | null>();
  function index(o: Fields, output: Fields) {
    if (!o || typeof o !== 'object' || !output) return;
    if (o._key) usage.set(o._key, usage.has(o._key) ? null : [o, output]);
    for (const k of Object.keys(o)) index(o[k], output[k]);
  }
  index(before, previous.payload);
  function keep(out: Fields, now: Fields, old: Fields, delivered: Fields) {
    if (!out || !now || typeof out !== 'object') return;
    if (now._key && usage.has(now._key)) {
      const previousUsage = usage.get(now._key);
      if (!previousUsage) return;
      [old, delivered] = previousUsage;
    }
    if (!old || !delivered) {
      for (const key of Object.keys(out)) keep(out[key], now[key], old?.[key], delivered?.[key]);
      return;
    }
    if (
      now.src &&
      old.src &&
      !now.alt?.trim() &&
      !old.alt?.trim() &&
      !now.decorative &&
      !old.decorative &&
      now.altRefresh === old.altRefresh &&
      typeof delivered.alt === 'string'
    ) {
      const medium = (v: string) => assets.get(mediaPattern.exec(v)?.[1] ?? '')?.media_id;
      if (medium(now.src) && medium(now.src) === medium(old.src)) {
        if (typeof out.alt === 'object') out.alt[lang] = delivered.alt;
        else out.alt = delivered.alt;
      }
    }
    for (const k of Object.keys(out)) {
      const key =
        Array.isArray(out) && Array.isArray(old) && (now[k]?._key || now[k]?.id)
          ? predecessor(now[k], old, +k)
          : k;
      keep(out[k], now[k], old[key], delivered[key]);
    }
  }
  keep(doc, localize(raw, lang), before, previous.payload);
}
export function project(
  items: Item[],
  prior: Address[],
  history: Address[],
  assets: Map<string, AssetRow>,
  key?: () => string,
  ambiguous?: Lookup['ambiguous'],
  pinned = new Map<string, Fields>()
) {
  const { refs, shares, claims, crumbs } = addresses(items, prior, history, key);
  refs.ambiguous = ambiguous;
  const inspected = collect(items, refs, assets);
  const errors = inspected.flatMap(({ item, read }) =>
    read.flatMap((r) =>
      r.edges
        .filter((e) => e.issue)
        .map((e) => item.source_key + ' ' + e.locale + e.pointer + ' → ' + e.issue)
    )
  );
  if (errors.length) throw new ContentError(errors.join(' · '));
  const mediaLabels = items.find((x) => x.kind === 'menu' && x.draft.global === 'components')?.draft
    .values;
  const projected = new Map<string, Projection>(),
    stack = new Set<string>();
  const byId = new Map(inspected.map((d) => [d.item.id, d]));
  function render(id: string, l: Locale): Projection {
    const k = l + id,
      existing = projected.get(k);
    if (existing) return existing;
    requireValue(!stack.has(k), 'Einbettungszyklus ' + id);
    stack.add(k);
    const { item, read } = byId.get(id)!;
    const { edges, resolved, files } = read.find((r) => r.l === l)!;
    if (item.kind === 'post' || item.draft.pageSpec) mediaControls(resolved.sections, mediaLabels, l);
    const embedded: Fields = {};
    for (const edge of edges.filter((e) => e.role === 'embed')) {
      const child = render(edge.target!, l);
      embedded[edge.pointer] = child.payload;
      for (const f of child.files) files.push({ ...f, pointer: edge.pointer + f.pointer });
    }
    let row: Projection;
    if (item.origin === 'collection-entry') {
      const visible: Usage[] = [];
      const payload: Fields = collectionOutput(item, l);
      if (resolved.sections.length) {
        mediaControls(resolved.sections, mediaLabels, l);
        const doc = withDefaults(
          resolved,
          l,
          (file) => byId.get(assets.get(file)?.media_id ?? '')?.item.draft.meta?.alt?.[l]
        );
        payload.sections = detailSections({ ...doc, title: payload.title }, l, assets, visible);
      }
      row = { item, locale: l, files: visible, payload };
    } else if (item.draft.spatial)
      row = { item, locale: l, files: [], payload: { kind: item.draft.spatial, key: item.draft.key } };
    else if (item.draft.domain && item.draft.domain !== 'model') {
      row = {
        item,
        locale: l,
        files: [],
        payload: { domain: item.draft.domain, title: item.draft.title[l] }
      };
    } else if (item.kind === 'post') {
      // Resolve links into a localized copy while preserving draft-level bilingual metadata.
      const visible: Usage[] = [];
      const doc: Fields = withDefaults(
        { ...item.draft, sections: resolved.sections },
        l,
        (file) => byId.get(assets.get(file)?.media_id ?? '')?.item.draft.meta?.alt?.[l]
      );
      // A revision re-used by another release keeps its actual chosen alt values, even
      // when a different post selects a newer revision of the same medium.
      const prior = pinned.get(item.revision_id! + ':' + l);
      const last = pinned.get('last:' + item.id + ':' + l);
      if (!prior && last) preserveDefaults(doc, item.draft, last, l, assets);
      if (prior) {
        doc.image = structuredClone(item.draft.image);
        doc.image.alt[l] = prior.image.alt;
        function keep(o: Fields, p: Fields) {
          if (!o || !p || typeof o !== 'object') return;
          if (o.src && typeof p.alt === 'string') o.alt = p.alt;
          for (const k of Object.keys(o)) keep(o[k], p[k]);
        }
        keep(doc.sections, prior.sections);
      }
      const post = postOutput(doc, l, assets, visible);
      // Resolve references against this selection only. Legacy catalogues still use the old reader.
      const source = (key: string) => byId.get(refs.keys.get(key) ?? key)?.item;
      const projects: Item[] = item.draft.projectIds?.map(source) ?? [];
      const hero = item.draft.teaserFrom && source(item.draft.teaserFrom);
      const payload: Fields = post.payload;
      if (projects.length && projects.every((x) => x?.draft.template === 'standard'))
        payload.projectLinks = projects.map((x) => ({
          title: x.draft.title[l],
          href: href(l, refs.paths.get(x.id)![l])
        }));
      if (hero?.draft.template === 'standard') {
        const project = render(hero.id, l);
        const first = project.payload.sections.find((x: Fields) => x.type === 'hero');
        requireValue(first?.video?.src, hero.source_key + ' · Projektvideo wird im Blog benötigt');
        const { src, provider, label, width, height } = first.video;
        payload.teaserVideo = { src, provider, label, width, height };
        const file = project.files.find(
          (x) => x.role === 'video' && src === process.env.ORIGIN + '/media/' + x.file
        );
        if (file) visible.push({ ...file, pointer: '/teaserVideo/src' });
      }
      row = { item, locale: l, files: visible, ...post };
    } else if (item.kind === 'menu' && item.draft.global) {
      const visible: Usage[] = [];
      row = { item, locale: l, files: visible, payload: settings(resolved, l, assets, visible) };
    } else if (item.kind === 'menu' && item.draft.area) {
      row = { item, locale: l, files, payload: menuOutput(resolved, l) };
    } else if (item.draft.pageSpec && isPage(item)) {
      const ancestors = (crumbs.get(id) ?? []).map((parent) => byId.get(parent)!.item);
      const doc = withDefaults(
        resolved,
        l,
        (file) => byId.get(assets.get(file)?.media_id ?? '')?.item.draft.meta?.alt?.[l]
      );
      const last = pinned.get('last:' + item.id + ':' + l);
      if (last) preserveDefaults(doc, item.draft, last, l, assets);
      const visible: Usage[] = [];
      row = {
        item,
        locale: l,
        files: visible,
        ...pageOutput(item, doc, l, refs.paths, ancestors, assets, visible)
      };
    } else {
      if (item.kind === 'resource' && !item.draft.profile)
        for (const f of files) {
          const medium = byId.get(f.medium)?.item.draft;
          requireValue(
            medium?.group === item.draft.group && medium?.role === f.role,
            'Inkompatible Ressourcengruppe ' + f.pointer
          );
        }
      row = {
        item,
        locale: l,
        files,
        payload: {
          ...(item.kind === 'media' ? { fileId: resolved.fileId } : resolved),
          ...(Object.keys(embedded).length ? { embedded } : {}),
          ...(crumbs.has(id)
            ? { breadcrumbs: crumbs.get(id)!.map((x) => href(l, refs.paths.get(x)![l])) }
            : {})
        }
      };
    }
    if (shares.has(id)) row.payload.sharePath = '/go/' + shares.get(id);
    projected.set(k, row);
    stack.delete(k);
    return row;
  }
  for (const item of items) for (const l of locales) render(item.id, l);
  const outputs = [...projected.values()];
  for (const lang of locales)
    composeModels(
      outputs.filter((o) => o.locale === lang),
      assets,
      lang
    );
  for (const lang of locales)
    composeSpatial(
      outputs.filter((o) => o.locale === lang),
      refs,
      lang,
      pinned
    );
  attachImages(outputs, items, assets);
  return { inspected, claims, paths: refs.paths, outputs };
}
