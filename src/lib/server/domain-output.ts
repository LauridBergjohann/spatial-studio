import { activeBlock, details } from '../detail.ts';
import { searchBody } from './search-body.ts';
import { recommendations } from '../slots.ts';
import { selectModels } from '../model-query.ts';
import { localize, mediaPattern, type Fields, type Locale } from '../content.ts';
import { requireValue, type Item, type Edge } from './records.ts';
import type { AssetRow, Usage } from './posts.ts';
import type { Projection } from './projection.ts';
import { href } from '../routes.ts';

export function domainEdges(
  item: Item,
  l: Locale,
  docs: Map<string, Item>,
  assets: Map<string, AssetRow>
) {
  const edges: Edge[] = [],
    d = item.draft;
  function ref(id: string, pointer: string, role: string) {
    const t = docs.get(id);
    const ok = t && id !== item.id && (role === 'parent' ? t.draft.pageSpec : t.draft.domain === role);
    edges.push({
      pointer,
      role,
      locale: l,
      ...(ok
        ? { target: id }
        : {
            issue:
              role + ' · ' + (id === item.id ? 'Selbstbezug' : (t?.source_key ?? id ?? 'Auswahl fehlt'))
          })
    });
  }
  function list(rows: Fields[] | undefined, path: string, role: string) {
    rows?.forEach((r, i) => ref(r.id, path + '/' + i + '/id', role));
  }
  if (d.domain === 'model') {
    ref(d.position?.parentId, '/position/parentId', 'parent');
    ref(d.designerId, '/designerId', 'designer');
    ref(d.kitId, '/kitId', 'kit');
    if (d.seriesId) ref(d.seriesId, '/seriesId', 'series');
    list(d.related, '/related', 'model');
    list(d.collections, '/collections', 'collection');
    d.collections?.forEach((u: Fields, i: number) =>
      list(u.refs, '/collections/' + i + '/refs', 'reference')
    );
    if (d.query?.seriesId) ref(d.query.seriesId, '/query/seriesId', 'series');
  } else if (d.domain === 'kit') ref(d.creditsId, '/creditsId', 'credits');
  else if (d.domain === 'collection') list(d.refs, '/refs', 'reference');
  function visit(x: any, path: string) {
    if (x && typeof x === 'object' && !x.fileId) {
      for (const [k, v] of Object.entries(x)) if (k !== 'basis') visit(v, path + '/' + k);
      return;
    }
    const id = x?.fileId ?? (typeof x === 'string' ? mediaPattern.exec(x)?.[1] : undefined);
    if (!id) return;
    const asset = assets.get(id);
    const valid = asset?.media_id && !asset.blocked_at && (!x.fileId || asset.media_id === x.mediaId);
    edges.push({
      pointer: path,
      role: path.split('/').at(-1)!,
      locale: l,
      ...(valid
        ? { medium: asset.media_id, file: id }
        : { issue: 'Datei fehlt, gesperrt oder falsch zugeordnet' })
    });
  }
  const { sections, ...base } = d;
  visit(base, '');
  return { edges, files: [] as Usage[], resolved: localize(d, l) };
}

export function composeModels(outputs: Projection[], assets: Map<string, AssetRow>, l: Locale) {
  const byId = new Map(outputs.map((o) => [o.item.id, o]));
  const source = outputs
    .filter((o) => o.item.draft.domain === 'model')
    .map((o) => ({ id: o.item.id, ...o.item.draft }));
  const models = selectModels(source, l, { name: 'overview', limit: 1000, order: 'rank' }).map((x) =>
    byId.get(x.id)!
  );
  requireValue(
    source.length === models.length,
    'Modellübersicht · Grenze von 1.000 Einträgen überschritten'
  );
  const grid = outputs.find((x) => x.item.source_key === 'brick-design' && x.item.kind === 'catalog');
  if (!models.length && !outputs.some((o) => o.item.draft.domain)) return;
  requireValue(grid, 'Modellübersicht fehlt');
  const doc = (id: string) => byId.get(id)!.item.draft;
  const title = (id: string) => doc(id).title[l];
  function asset(out: Projection, value: string | Fields, pointer: string, role: string) {
    const file = typeof value === 'string' ? mediaPattern.exec(value)?.[1] : value.fileId;
    const a = file && assets.get(file);
    requireValue(
      a?.media_id &&
        !a.blocked_at &&
        (typeof value === 'string'
          ? ['image/jpeg', 'image/webp', 'image/png'].includes(a.mime)
          : a.media_id === value.mediaId),
      out.item.source_key + ' · ' + pointer + ' · Medienrolle'
    );
    out.files.push({ pointer, role, file, medium: a.media_id });
    return process.env.ORIGIN + '/media/' + file;
  }
  const cards = new Map<string, Fields>();
  for (const o of models) {
    const d = o.item.draft,
      p = o.payload,
      k = doc(d.kitId);
    const poster = asset(o, d.poster, '/poster', 'poster');
    const base = structuredClone(k.base),
      scene = structuredClone(k.scene);
    for (const role of ['low', 'high', 'scene']) {
      const resource = role === 'scene' ? scene : base.geometry[role];
      resource.url = asset(o, k.files[role], '/kit/' + role, role);
    }
    base.id = p.id;
    base.fallbackImage = poster;
    const a = assets.get(mediaPattern.exec(d.poster)![1])!;
    base.fallbackImageSize = [a.width, a.height];
    const card = {
      id: p.id,
      name: p.title,
      description: p.description,
      href: href(l, p.slug),
      image: poster,
      geometry: base.geometry.low.url,
      slugs: p.slugs,
      designer: title(d.designerId),
      series: d.seriesId ? title(d.seriesId) : undefined,
      age: d.age,
      bricks: k.parts,
      steps: k.steps
    };
    cards.set(o.item.id, card);
    p.card = card;
    p.model = { ...card, base, scene, assemblyView: k.assemblyView };
  }
  for (const o of models) {
    const d = o.item.draft,
      p = o.payload,
      m = p.model,
      k = doc(d.kitId),
      story = localize(d.story, l);
    const image = (v: Fields, path: string) => {
      const a = assets.get(mediaPattern.exec(v.src)![1])!;
      return {
        src: asset(o, v.src, path + '/src', 'photo'),
        width: a.width,
        height: a.height,
        alt: v.alt,
        ...(v.small ? { small: asset(o, v.small, path + '/small', 'photo') } : {})
      };
    };
    if (d.detailOrder) m.detailOrder = d.detailOrder;
    Object.assign(m, details(d, l));
    const show = (k: string) => activeBlock(d, k);
    m.media = localize(d.media, l).map((v: Fields, i: number) => ({
      id: v.id,
      kind: 'image',
      fit: v.fit,
      label: v.label,
      ...image(v, '/media/' + i),
      ...(v.thumbnail ? { thumbnail: asset(o, v.thumbnail, '/media/' + i + '/thumbnail', 'photo') } : {})
    }));
    m.editorial = {
      headline: show('description') ? story.headline : '',
      paragraphs: show('description') ? story.paragraphs.map((r: Fields) => r.text) : [],
      ...(show('description') && story.panorama
        ? { panorama: image(story.panorama, '/story/panorama') }
        : {}),
      articles: (show('description') ? story.articles : []).map((r: Fields, i: number) => ({
        id: r.id,
        text: r.text,
        headline: r.headline,
        image: image(r.image, '/story/articles/' + i + '/image')
      })),
      included: show('included')
        ? {
            image: image(story.included.image, '/story/included/image'),
            items: story.included.items.map(({ _key, ...r }: Fields) => r)
          }
        : null
    };
    m.related = (show('related') ? recommendations(d, source, o.item.id, l) : []).map((r: Fields) => ({
      ...cards.get(r.id),
      base: byId.get(r.id)!.payload.model.base
    }));
    const seen = new Set<string>();
    m.collections = (show('related') ? d.collections : []).map((u: Fields, i: number) => {
      const g = doc(u.id);
      requireValue(!seen.has(u.id), 'Sammlung doppelt');
      seen.add(u.id);
      const refs = u.refs ?? g.refs;
      requireValue(refs.length, g.title[l] + ' · Auswahl fehlt');
      return {
        title: (u.title ?? g.title)[l],
        introduction: (u.introduction ?? g.introduction)[l],
        cardSize: g.cardSize,
        list: refs.map((r: Fields, j: number) => {
          const v = doc(r.id);
          return {
            id: v.code,
            eyebrow: v.code,
            title: v.title[l],
            href: v.url,
            image: {
              src: asset(o, v.src, '/collections/' + i + '/refs/' + j + '/src', 'photo'),
              alt: v.alt[l]
            }
          };
        })
      };
    });
    const bound = (role: string) => asset(o, k.files[role], '/kit/' + role, role);
    m.downloads = Object.fromEntries(
      ['pdf', 'csv', 'xml']
        .filter(
          (role) => d.downloads[role] && show(role === 'pdf' ? 'assembly-instructions' : 'parts-list')
        )
        .map((role) => [role, bound(role)])
    );
    m.guide = {
      title: k.documentTitle,
      count: k.pageCount,
      pages: (show('assembly-instructions') ? k.pages : []).map((v: Fields, i: number) => ({
        number: v.number,
        width: v.width,
        height: v.height,
        src: asset(o, v.src, '/kit/pages/' + i, 'preview')
      }))
    };
    m.inventory = bound('runtime');
    m.targets = bound('targets');
    m.authors = doc(k.creditsId).names.map((a: Fields) => a.name);
    m.labels = Object.fromEntries((d.annotations ?? []).map((r: Fields) => [r.id, r.label[l]]));
    p.searchImage = m.image;
    o.search = [
      m.name,
      m.description,
      m.series,
      m.designer,
      m.editorial.headline,
      ...m.editorial.paragraphs,
      ...m.editorial.articles.flatMap((r: Fields) => [r.headline, r.text]),
      ...(m.editorial.included?.items ?? []).map((r: Fields) => r.title),
      m.subtitle,
      m.eyebrow,
      p.sections ? searchBody(p.sections) : ''
    ]
      .filter(Boolean)
      .join(' ');
  }
  // A reused kit keeps its detail camera. Reserve a separate slot in the overview.
  const occupied = new Set<string>(),
    portrait = new Set<string>();
  let spare = 0;
  grid.payload.models = models.map((o) => {
    const base = structuredClone(o.payload.model.base),
      scene = o.payload.model.scene;
    const placement = base.environmentOptions.placement;
    const position = () => JSON.stringify(placement.position);
    const narrow = () => JSON.stringify(placement.portrait?.position ?? placement.position);
    while (occupied.has(position()) || portrait.has(narrow())) {
      placement.position = [0, 0, -0.02 - spare * 0.52];
      placement.portrait = { ...placement.portrait, position: [0.11, 0, -0.076 - spare * 0.52] };
      spare++;
    }
    occupied.add(position());
    portrait.add(narrow());
    return { ...o.payload.card, base, scene };
  });
}
