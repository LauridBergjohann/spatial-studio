import type { SectionTypeMap, SectionData } from '@page-sections/core';
import { extractSectionText } from '@page-sections/core';
import { validateSections } from '@page-sections/core/validation';
import type { Fields, Section, Asset } from './content.ts';
import { sectionKeys } from './section-keys.ts';

type Type = keyof SectionTypeMap;
const pair = (de = '', en = '') => ({ de, en });
const key = () => 'item-' + crypto.randomUUID();
const paragraph = () => ({ type: 'paragraph', text: pair() });
export function photo(assets: Asset[] = [], i = 0) {
  const a = assets[i] ?? assets[0];
  return {
    src: a ? '/private/' + a.id : '',
    alt: pair(),
    ...(a ? { width: a.width, height: a.height } : {})
  };
}
export function seed(kind: string, assets: Asset[] = []): Fields {
  const id = key(),
    title = pair(),
    image = photo(assets);
  switch (kind) {
    case 'action':
      return { label: pair(), href: '' };
    case 'rich':
      return { blocks: [paragraph()] };
    case 'video':
      return { provider: 'html5', src: '' };
    case 'document':
      return { label: pair(), pages: [] };
    case 'page':
      return { src: '', width: 0, height: 0 };
    case 'media':
      return { kind: 'image', image };
    case 'card':
      return { id, title, itemKey: id };
    case 'feature':
      return { id, title, icon: 'brand:svelte', description: pair() };
    case 'entry':
      return { id, headline: pair() };
    case 'chapter':
      return { label: pair(), start: 0 };
    case 'track':
      return { src: '', language: 'de', label: pair() };
    case 'event':
      return { id, title, type: 'point', date: String(new Date().getFullYear()) };
    case 'category':
      return { id, title, color: '#267084', events: [seed('event')] };
    case 'gridBlock':
      return { id, sections: [] };
    case 'art':
      return image;
    default:
      return {};
  }
}

// Each node declares its own fields. Children never inherit a parent's permissions.
export type Shape = Record<string, string>;
export const choices: Record<string, string[]> = {
  layout: ['wide', 'narrow', 'full', 'inherit'],
  spacing: ['none', 'tight', 'normal', 'loose', 'spacious'],
  headingSize: ['m', 'l', 'xl'],
  headingAlign: ['left', 'center', 'right'],
  headingLevel: ['1', '2', '3', '4', '5', '6'],
  divider: ['none', 'top', 'bottom', 'both'],
  variant: ['default', 'content', 'feature'],
  tone: ['standard', 'muted'],
  size: ['s', 'm', 'l'],
  color: [
    'transparent',
    'standard',
    'muted',
    'transparentToStandard',
    'transparentToMuted',
    'standardToTransparent',
    'standardToMuted',
    'mutedToTransparent',
    'mutedToStandard'
  ],
  placement: ['below', 'overlay'],
  aspect: ['none', '4/3', '16/9', '2/1', 'square'],
  mediaAspect: ['3/2', '4/3', '1/1'],
  side: ['left', 'right'],
  fit: ['cover', 'contain'],
  align: ['top', 'center', 'bottom'],
  mediaWidth: ['40', '50', '60'],
  composition: ['overlay', 'artwork'],
  corner: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
  docMode: ['scroll', 'enter', 'none'],
  docVariant: ['auto', 'compact', 'standard', 'wide'],
  provider: ['html5', 'youtube'],
  play: ['player', 'loop'],
  direction: ['ascending', 'descending'],
  axis: ['top', 'bottom'],
  stage: ['full', 'contained'],
  iconTone: ['standard', 'muted', 'primary'],
  mode: ['slider', 'toggle'],
  textTone: ['light', 'dark'],
  textAlign: ['start', 'center'],
  surface: ['standard', 'full'],
  actionVariant: ['primary', 'secondary', 'text']
};
export const geometry: Shape = {
  layout: 'layout',
  spacing: 'spacing',
  reading: 'bool',
  headingLevel: 'headingLevel',
  headingSize: 'headingSize',
  headingAlign: 'headingAlign',
  divider: 'divider',
  variant: 'variant',
  background: 'background',
  style: 'style'
};
const introduction = { introduction: 'text', introductionContent: 'rich' };
const common: Shape = {
  id: 'id',
  type: 'id',
  title: 'text',
  headline: 'text',
  eyebrow: 'text',
  ...introduction,
  ...geometry,
  aliases: 'strings'
};
const mediaStyle = { mediaAspect: 'mediaAspect', mediaFit: 'fit' };
const cards = {
  list: 'card[]',
  cardSize: 'size',
  cardShadow: 'bool',
  cardTone: 'tone',
  ...mediaStyle,
  mediaHoverZoom: 'bool',
  contentPlacement: 'placement',
  textTone: 'textTone',
  textAlign: 'textAlign'
};
const actions = { actions: 'action[]' },
  artwork = { objectFit: 'fit', objectPosition: 'position' };
const source = {
  src: 'movie',
  poster: 'poster',
  label: 'text',
  captions: 'track[]',
  width: 'number',
  height: 'number',
  ...artwork
};
export const shapes: Record<string, Shape> = {
  background: { color: 'color', size: 'surface' },
  style: { width: 'width', color: 'paint' },
  art: {
    src: 'photo',
    srcDark: 'dark',
    alt: 'text',
    width: 'number',
    height: 'number',
    aspect: 'aspect',
    ...artwork,
    sizes: 'sizes'
  },
  video: { provider: 'provider', mode: 'play', ...source, controls: 'controls', corner: 'corner' },
  clip: source,
  controls: { play: 'text', pause: 'text', open: 'text', error: 'text' },
  track: { src: 'captions', language: 'plain', label: 'text' },
  document: {
    pages: 'page[]',
    label: 'text',
    href: 'href',
    download: 'download',
    mode: 'docMode',
    variant: 'docVariant'
  },
  page: { src: 'paper', width: 'number', height: 'number', sizes: 'sizes' },
  chapter: { label: 'text', start: 'time' },
  action: { label: 'text', href: 'href', variant: 'actionVariant' },
  card: {
    id: 'id',
    itemKey: 'id',
    title: 'text',
    href: 'href',
    eyebrow: 'text',
    description: 'text',
    subtitle: 'text',
    image: 'art',
    footer: 'inline',
    ...actions
  },
  feature: { id: 'id', itemKey: 'id', title: 'text', href: 'href', icon: 'icon', description: 'text' },
  entry: {
    id: 'id',
    media: 'media',
    eyebrow: 'text',
    headline: 'text',
    ...introduction,
    content: 'rich',
    ...actions
  },
  category: { id: 'id', title: 'text', color: 'paint', icon: 'icon', events: 'event[]' },
  event: {
    id: 'id',
    title: 'text',
    label: 'text',
    icon: 'icon',
    description: 'description',
    media: 'media',
    image: 'art',
    tags: 'tags',
    action: 'action',
    type: 'eventType',
    date: 'date',
    start: 'date',
    end: 'date'
  },
  comparison: {
    a: 'view',
    b: 'view',
    description: 'text',
    unavailable: 'text',
    mode: 'mode',
    position: 'percent',
    ...artwork,
    caption: 'text'
  },
  view: { label: 'text', image: 'art' },
  gridBlock: { id: 'id', span: 'span', sections: 'section[]' },
  rich: { body: 'text', format: 'plain', blocks: 'block[]' },
  paragraph: { type: 'id', text: 'inline', variant: 'plain' },
  address: { type: 'id', name: 'text', lines: 'inline[]' },
  list: { type: 'id', items: 'inline[]', ordered: 'bool' },
  panel: { type: 'id', title: 'text', blocks: 'block[]', tone: 'tone', ...actions },
  itemList: { type: 'id', items: 'part[]' },
  part: { id: 'id', quantity: 'number', title: 'text', description: 'text' },
  run: { type: 'id', text: 'text', href: 'href' }
};
const define = (
  de: string,
  en: string,
  group: string,
  about: string,
  symbol: string,
  fields: Shape,
  initial: (assets: Asset[]) => Fields = () => ({})
) => ({
  version: 1,
  label: pair(de, en),
  group,
  about,
  symbol,
  fields: { ...common, ...fields },
  initial,
  validate: (section: SectionData) => validateSections([section]),
  search: (section: SectionData) => extractSectionText([section], { code: true }),
  project: (section: Fields, visit?: Visit) => output(section, 'section', '', visit)
});
export const catalogue = {
  heading: define('Überschrift', 'Heading', 'Text', 'Kapitel oder Seite einleiten', 'H₁', {}, () => ({
    headline: pair('Überschrift', 'Heading')
  })),
  richText: define(
    'Rich Text',
    'Rich text',
    'Text',
    'Absätze, Aufzählungen und Links',
    '¶',
    shapes.rich,
    () => seed('rich')
  ),
  panel: define(
    'Hinweis',
    'Panel',
    'Text',
    'Text mit abgesetzter Fläche',
    '▣',
    { blocks: 'block[]', tone: 'tone', ...actions },
    () => seed('rich')
  ),
  code: define(
    'Quelltext',
    'Code',
    'Text',
    'Code mit Zeilennummern',
    '</>',
    {
      code: 'code',
      language: 'plain',
      filename: 'plain',
      lineNumbers: 'bool',
      highlightLines: 'numbers',
      wrap: 'bool',
      tone: 'tone'
    },
    () => ({ code: '' })
  ),
  image: define(
    'Bild',
    'Image',
    'Medien',
    'Foto oder Illustration mit Bildtext',
    '◩',
    { image: 'art', description: 'text', imageSide: 'side' },
    (a) => ({ image: photo(a) })
  ),
  comparison: define(
    'Bildvergleich',
    'Image comparison',
    'Medien',
    'Zwei Bilder schieben oder umschalten',
    '◧',
    { comparison: 'comparison', ...actions },
    (a) => ({
      comparison: {
        a: { image: photo(a), label: pair('Vorher', 'Before') },
        b: { image: photo(a, 1), label: pair('Nachher', 'After') },
        mode: 'slider',
        position: 50,
        description: pair(),
        unavailable: pair('Bild nicht verfügbar', 'Image unavailable')
      }
    })
  ),
  hero: define(
    'Aufmacher',
    'Hero',
    'Medien',
    'Motiv, Video und Text kombinieren',
    '◲',
    {
      size: 'size',
      textBackground: 'bool',
      ...actions,
      composition: 'composition',
      imageSide: 'side',
      image: 'art',
      video: 'video'
    },
    () => ({ headline: pair() })
  ),
  video: define(
    'Video',
    'Video',
    'Medien',
    'Player mit Vorschaubild',
    '▷',
    { video: 'video', description: 'text', videoSide: 'side' },
    () => ({ video: seed('video') })
  ),
  videoChapters: define(
    'Videokapitel',
    'Video chapters',
    'Medien',
    'Zu Zeitmarken springen',
    '▹≡',
    {
      video: 'clip',
      chapters: 'chapter[]',
      description: 'text',
      ...actions,
      autoplay: 'bool',
      loop: 'bool'
    },
    () => ({ video: { src: '', poster: '', label: pair() }, chapters: [seed('chapter')] })
  ),
  mediaText: define(
    'Bild und Text',
    'Media and text',
    'Medien',
    'Bild, Film oder Dokument neben Text',
    '◫',
    {
      media: 'media',
      mediaSide: 'side',
      mediaWidth: 'mediaWidth',
      align: 'align',
      bleed: 'bool',
      content: 'rich',
      ...actions
    },
    (a) => ({ media: seed('media', a), mediaSide: 'left', mediaWidth: 50, content: seed('rich') })
  ),
  mediaGrid: define(
    'Medienraster',
    'Media grid',
    'Sammlungen',
    'Unterschiedliche Medien gruppieren',
    '▦',
    { items: 'entry[]', itemSpan: 'span', ...mediaStyle },
    () => ({ items: [seed('entry')] })
  ),
  features: define(
    'Merkmale',
    'Features',
    'Sammlungen',
    'Symbole mit Kurztexten',
    '✧',
    { list: 'feature[]', featureSize: 'size', iconTone: 'iconTone' },
    () => ({ list: [seed('feature')] })
  ),
  cardGrid: define(
    'Kartenraster',
    'Cards',
    'Sammlungen',
    'Verlinkte Karten in Spalten',
    '▤',
    { ...cards, itemSpan: 'span' },
    () => ({ list: [seed('card')] })
  ),
  carousel: define(
    'Karussell',
    'Carousel',
    'Sammlungen',
    'Durch Karten blättern',
    '▥',
    { ...cards, controls: 'bool', initialItemKey: 'id' },
    () => ({ list: [seed('card')] })
  ),
  grid: define(
    'Raster',
    'Grid',
    'Sammlungen',
    'Spalten mit eigenen Abschnitten',
    '⊞',
    { blocks: 'gridBlock[]' },
    () => ({ blocks: [seed('gridBlock')] })
  ),
  timeline: define(
    'Zeitachse',
    'Timeline',
    'Sammlungen',
    'Kategorien und Ereignisse',
    '┊',
    {
      categories: 'category[]',
      direction: 'direction',
      axisPosition: 'axis',
      stageWidth: 'stage',
      initialScale: 'number',
      clustering: 'bool',
      zoomLabel: 'text',
      categoriesLabel: 'text',
      eventsLabel: 'text',
      closeLabel: 'text',
      tagsLabel: 'text',
      start: 'date',
      end: 'date',
      referenceDate: 'date',
      locale: 'text',
      presentLabel: 'text',
      emptyLabel: 'text'
    },
    () => ({ categories: [seed('category')], locale: pair('de', 'en') })
  )
} satisfies Record<Type, ReturnType<typeof define>>;
export function entry(type: string) {
  return Object.hasOwn(catalogue, type) ? catalogue[type as Type] : undefined;
}
export function createSection(type: string, assets: Asset[] = []): Section {
  const meta = entry(type);
  if (!meta) throw Error('Unbekannter Baustein');
  const row = {
    ...meta.initial(assets),
    type,
    id: 'section-' + crypto.randomUUID(),
    title: { ...meta.label },
    layout: 'wide',
    spacing: 'normal'
  };
  sectionKeys([row]);
  return row;
}
export type Visit = (kind: string, value: any, path: string, parent: Fields) => any;
export function output(value: any, kind: string, path = '', visit?: Visit): any {
  if (value === undefined) return;
  if (kind === 'tags' || kind === 'strings') kind = 'plain[]';
  if (kind === 'numbers') kind = 'number[]';
  if (kind === 'inline' && Array.isArray(value)) kind = 'run[]';
  if (kind === 'description' && typeof value === 'object') kind = 'rich';
  if (kind.endsWith('[]')) {
    if (!Array.isArray(value)) throw Error(path + ' · Liste erwartet');
    return value.map((v, i) => output(v, kind.slice(0, -2), path + '/' + i, visit));
  }
  let fields: Shape | undefined;
  if (kind === 'section') fields = entry(value?.type)?.fields;
  else if (kind === 'media' && ['image', 'video', 'document'].includes(value?.kind))
    fields = { kind: 'id', [value.kind]: value.kind === 'image' ? 'art' : value.kind };
  else if (
    kind === 'block' &&
    ['paragraph', 'list', 'address', 'itemList', 'panel'].includes(value?.type)
  )
    fields = shapes[value.type];
  else if (kind === 'span' && typeof value === 'object')
    fields = { xs: 'number', s: 'number', m: 'number', l: 'number' };
  else if (Object.hasOwn(shapes, kind)) fields = shapes[kind];
  if (!fields) {
    if (['section', 'block', 'media'].includes(kind))
      throw Error(path + ' · Unbekannter Baustein ' + (value?.type ?? value?.kind));
    if (value === null || typeof value === 'object') throw Error(path + ' · Einzelwert erwartet');
    return value;
  }
  const result: Fields = {};
  for (const [k, role] of Object.entries(fields)) {
    if (!Object.hasOwn(value, k) || value[k] === undefined) continue;
    if (kind === 'run' && k === 'href' && value.type !== 'link') continue;
    if (kind === 'event' && k === 'image' && value.media) continue;
    if (kind === 'video' && ['controls', 'corner'].includes(k) && value.mode !== 'loop') continue;
    const pointer = path + '/' + k;
    const v = output(value[k], role, pointer, visit);
    result[k] = visit ? visit(role, v, pointer, result) : v;
  }
  return result;
}
