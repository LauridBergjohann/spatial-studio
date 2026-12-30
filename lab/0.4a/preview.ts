import {
  locales,
  read,
  isPage,
  type Doc,
  type FileRef,
  type Locale,
  type Page,
  type Role
} from './schema.ts';

type Use = {
  source: string;
  rev: number;
  pointer: string;
  target: string;
  relation: 'link' | 'parent' | 'embed' | 'file';
  anchor?: string;
  media?: string;
  language?: Locale;
};
type Entry = { media: string; role: Role | 'image'; group?: string; available: boolean };
export type Catalog = Record<string, Entry>;
type Route = { page: string } | { redirect: string };
type Target = { target: string; anchor?: string };
type Artifact = { source: string; locale: Locale; data: unknown };
export type Release = { members: Doc[]; uses: Use[]; routes: Record<string, Route>; output: Artifact[] };

function unique(list: string[], context: string) {
  if (new Set(list).size !== list.length) throw Error('Duplicate ' + context);
}

function routesFor(members: Doc[]) {
  const routes: Record<string, Route> = {};
  function add(lang: Locale, path: string, value: Route) {
    const key = '/' + lang + '/' + path;
    if (/^(api|media|admin|_app|suche|search|sitemap|rss)(\/|$)|^blog\/feed(\/|$)/.test(path))
      throw Error('Reserved ' + key);
    if (routes[key]) throw Error('Collision ' + key);
    routes[key] = value;
  }
  for (const doc of members)
    for (const lang of locales) {
      if (isPage(doc)) add(lang, doc.paths[lang], { page: doc.id });
      if (doc.kind === 'redirects')
        for (const rule of doc.rules)
          add(lang, rule.from[lang], { redirect: '/' + lang + '/' + rule.to[lang] });
    }
  for (const start of Object.keys(routes)) {
    const seen = new Set<string>();
    let path = start;
    for (;;) {
      if (seen.has(path)) throw Error('Redirect loop ' + path);
      seen.add(path);
      const item = routes[path];
      if (!item) throw Error('Broken redirect ' + start + ' -> ' + path);
      if ('page' in item) break;
      path = item.redirect;
    }
  }
  return routes;
}

export function preview(previous: Release | undefined, selected: unknown[], catalog: Catalog): Release {
  const changes = selected.map(read);
  unique(
    changes.map((d) => d.id),
    'selection'
  );
  const docs = new Map(previous?.members.map((d) => [d.id, structuredClone(d)]));
  for (const doc of changes) {
    const prior = docs.get(doc.id);
    if (prior && (prior.kind !== doc.kind || prior.rev >= doc.rev))
      throw Error('Revision conflict ' + doc.id);
    docs.set(doc.id, doc);
  }
  const members = [...docs.values()];
  const routes = routesFor(members);
  const uses: Use[] = [],
    output: Artifact[] = [];
  for (const doc of members) {
    if (isPage(doc))
      unique(
        doc.sections.map((s) => s.id),
        doc.id + ' section'
      );
    if (doc.kind === 'scene')
      unique(
        doc.placements.map((p) => p.id),
        doc.id + ' placement'
      );
  }
  // Store each source pointer once. Localized projections reuse the same edge.
  for (const doc of members) {
    const edges = new Map<string, Use>();
    function record(
      pointer: string,
      relation: Use['relation'],
      target: string,
      extra: Partial<Use> = {}
    ) {
      edges.set(pointer, { source: doc.id, rev: doc.rev, pointer, relation, target, ...extra });
    }
    function fail(pointer: string, reason: string): never {
      throw Error(doc.id + pointer + ' -> ' + reason);
    }
    function content(
      pointer: string,
      target: string,
      kind: Doc['kind'] | 'route',
      relation: 'link' | 'parent' | 'embed',
      anchor?: string
    ) {
      const other = docs.get(target);
      if (!other || (kind === 'route' ? !isPage(other) : other.kind !== kind))
        return fail(pointer, 'Missing ' + kind + ' ' + target);
      if (anchor && (!isPage(other) || !other.sections.some((s) => s.id === anchor)))
        fail(pointer, target + '#' + anchor);
      record(pointer, relation, target, anchor ? { anchor } : {});
      return other;
    }
    function media(pointer: string, ref: FileRef, role: Entry['role'] = 'image', language?: Locale) {
      const entry = Object.hasOwn(catalog, ref.file) ? catalog[ref.file] : undefined;
      if (!entry?.available || entry.media !== ref.media || entry.role !== role)
        return fail(pointer, 'Invalid ' + role + ' ' + ref.file);
      record(pointer, 'file', ref.file, { media: ref.media, ...(language ? { language } : {}) });
      return '/media/' + ref.file;
    }
    for (const lang of locales) {
      function resolve(pointer: string, link: Target, timeline = false) {
        const target = content(pointer, link.target, 'route', 'link', link.anchor) as Page;
        const href = '/' + lang + '/' + target.paths[lang] + (link.anchor ? '#' + link.anchor : '');
        if (!timeline) return { href };
        const block = target.sections.find((s) => s.id === link.anchor);
        if (block?.type !== 'publication') return fail(pointer, 'Expected publication');
        return { href, preview: '/media/' + block.preview[lang].file };
      }
      function project() {
        if (isPage(doc)) {
          if (doc.parent) content('/parent', doc.parent, 'route', 'parent');
          const cover = doc.cover;
          return {
            title: doc.title[lang],
            links: doc.links.map((link, i) => resolve('/links/' + i, link)),
            ...(cover
              ? {
                  cover: {
                    light: media('/cover/light', cover.light),
                    ...(cover.dark ? { dark: media('/cover/dark', cover.dark) } : {}),
                    alt: cover.alt[lang]
                  }
                }
              : {}),
            sections: doc.sections.map((s, i) => {
              const p = '/sections/' + i,
                base = { id: s.id, type: s.type };
              switch (s.type) {
                case 'heading':
                  return { ...base, title: s.title[lang] };
                case 'notice':
                  return { ...base, title: s.title[lang], required: s.required };
                case 'comparison':
                  return { ...base, a: media(p + '/a', s.a), b: media(p + '/b', s.b) };
                case 'timeline':
                  return {
                    ...base,
                    events: s.events.map((ev, j) => resolve(p + '/events/' + j, ev, true))
                  };
                case 'publication':
                  return {
                    ...base,
                    preview: media(p + '/preview/' + lang, s.preview[lang], 'image', lang)
                  };
                case 'embed':
                case 'stage': {
                  const id =
                    s.type === 'embed'
                      ? content(p + '/target', s.target, 'route', 'embed').id
                      : content(p + '/scene', s.scene, 'scene', 'embed').id;
                  return { ...base, include: id };
                }
              }
            })
          };
        }
        switch (doc.kind) {
          case 'menu':
            return doc.items.map((link, i) => resolve('/items/' + i, link));
          case 'scene':
            return doc.placements.map((p, i) => {
              content('/placements/' + i + '/object', p.object, 'object', 'embed');
              return { ...p };
            });
          case 'object':
            return { resource: content('/resource', doc.resource, 'resource', 'embed').id };
          case 'resource': {
            const files: Record<string, string> = {};
            const groups = new Set<string | undefined>();
            for (const role of Object.keys(doc.files) as Role[]) {
              const ref = doc.files[role];
              files[role] = media('/files/' + role, ref, role);
              groups.add(catalog[ref.file].group);
            }
            if (groups.size !== 1 || groups.has(undefined)) fail('/files', 'Mixed resource group');
            return files;
          }
          case 'redirects':
            return null;
        }
      }
      const data = project();
      if (data !== null) output.push({ source: doc.id, locale: lang, data });
    }
    uses.push(...edges.values());
  }
  // Parent and embedding form separate acyclic graphs. Links may be reciprocal.
  for (const relation of ['parent', 'embed']) {
    const done = new Set<string>(),
      visiting = new Set<string>();
    function visit(id: string) {
      if (done.has(id)) return;
      if (visiting.has(id)) throw Error(relation + ' cycle ' + id);
      visiting.add(id);
      for (const e of uses) if (e.source === id && e.relation === relation) visit(e.target);
      visiting.delete(id);
      done.add(id);
    }
    for (const { id } of members) visit(id);
  }
  // The test double exposes no mutable reference to a prepared release.
  function freeze<T>(value: T): T {
    if (value !== null && typeof value === 'object') {
      for (const child of Object.values(value)) freeze(child);
      Object.freeze(value);
    }
    return value;
  }
  return freeze({ members, uses, routes, output });
}

export function consumers(release: Release, file: string) {
  const ids = new Set(
    release.uses.filter((e) => e.relation === 'file' && e.target === file).map((e) => e.source)
  );
  for (const target of ids)
    for (const e of release.uses) {
      if (e.target === target && e.relation === 'embed') ids.add(e.source);
    }
  return release.members
    .filter((d) => isPage(d) && ids.has(d.id))
    .map((d) => d.id)
    .sort();
}
