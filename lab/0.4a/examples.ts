import type { FileRef, Input, Role, Block } from './schema.ts';
import type { Catalog, Release } from './preview.ts';

export const pair = (de: string, en = de) => ({ de, en });
export const file = (media: string, id = media): FileRef => ({ media, file: id });
export function page(id: string, sections: Block[] = [], paths = pair(id)) {
  return { id, rev: 1, format: 2 as const, kind: 'page' as const, paths, title: pair(id), sections };
}
export function data(r: Release, id: string, lang: 'de' | 'en' = 'de') {
  const found = r.output.find((o) => o.source === id && o.locale === lang);
  if (!found) throw Error('Missing output ' + id);
  return found.data;
}
export const catalog: Catalog = {};
const image = (media: string, id = media) => {
  catalog[id] = { media, available: true, role: 'image' };
  return file(media, id);
};
export const day = image('day', 'day-1'),
  night = image('night'),
  newDay = image('day', 'day-2');
const cover = { light: day, dark: night, alt: pair('Der Hafen', 'The harbour') };
export const article = {
  ...page(
    'blog-harbour',
    [{ type: 'comparison', id: 'light', a: day, b: night }],
    pair('blog/hafen', 'blog/harbour')
  ),
  kind: 'post',
  cover
} satisfies Input;
export const second = { ...page('landing'), cover: { light: day, alt: pair('Boote', 'Boats') } };
export const publications = {
  ...page(
    'publications',
    [{ id: 'paper', type: 'publication', preview: { de: image('paper-de'), en: image('paper-en') } }],
    pair('profil/schriften', 'profile/papers')
  ),
  links: [{ target: 'career' }]
};
export const career = page(
  'career',
  [{ type: 'timeline', id: 'jobs', events: [{ target: 'publications', anchor: 'paper' }] }],
  pair('profil/weg', 'profile/career')
);
export const parent = page('ships', [], pair('schiffe', 'ships'));
export const child = { ...page('dinghy', [], pair('schiffe/jolle', 'ships/dinghy')), parent: parent.id };
export const menu = {
  id: 'nav',
  rev: 1,
  format: 2,
  kind: 'menu',
  items: [{ target: parent.id }]
} satisfies Input;
export const additions = [child, { ...menu, rev: 2, items: [...menu.items, { target: child.id }] }];
export function resource(rev: number) {
  const group = 'van-' + rev;
  const part = (role: Role) => {
    const id = group + '-' + role;
    catalog[id] = { media: role, available: true, role, group };
    return file(role, id);
  };
  return {
    id: 'van-files',
    kind: 'resource',
    format: 2,
    rev,
    files: {
      low: part('low'),
      high: part('high'),
      poster: part('poster'),
      assembly: part('assembly'),
      inspection: part('inspection')
    }
  } satisfies Input;
}
export const model1 = resource(1),
  model2 = resource(2);
export const van = { id: 't3', kind: 'object', format: 2, rev: 1, resource: model1.id } satisfies Input;
export const scene = (id: string, x: number, rev = 1) =>
  ({
    id,
    kind: 'scene',
    format: 2,
    rev,
    placements: [{ id: 'parked', object: van.id, x, scale: 1 }]
  }) satisfies Input;
export const stages = [
  model1,
  van,
  scene('desk', 1),
  scene('garage', 3),
  page('home', [{ id: 'table', type: 'stage', scene: 'desk' }]),
  page('workshop', [{ id: 'yard', type: 'stage', scene: 'garage' }])
];
