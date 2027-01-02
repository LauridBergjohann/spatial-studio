import type { StudioImage } from './images.ts'
export interface AudioFile {
  id: string
  mimeType: 'audio/mpeg' | 'audio/mp4' | 'audio/wav' | 'audio/ogg' | 'audio/flac'
  size: number
  duration: number
  bitrate: number
  codecs: string
  sampleRate: number
  channels: number
}
export interface Chapter {
  start: number
  label: string
  translations?: Record<string, string>
}

export type AudioAsset = {
  source: 'file'
  variants: AudioFile[]
  duration: number
  chapters: Chapter[]
}
export const trackFields = ['title', 'description'] as const
export type TrackVersion<A> = { title?: string; description?: string; asset?: A }
export interface StudioTrack<
  K extends 'video' | 'audio',
  A extends { chapters: Chapter[] }
> extends Omit<StudioImage, 'type' | 'default' | 'localizations'> {
  type: K
  default: TrackVersion<A> & { asset: A }
  localizations: Record<string, TrackVersion<A>>
}
export type StudioAudio = StudioTrack<'audio', AudioAsset>
type Timeline = { chapters: Chapter[] }
export const audioFiles = (audio: StudioAudio) => trackAssets(audio).flatMap((a) => a.variants)
export const trackAssets = <A extends Timeline>(item: StudioTrack<'video' | 'audio', A>) =>
  [item.default, ...Object.values(item.localizations)].flatMap((v) => (v.asset ? [v.asset] : []))
export function resolveTrack<K extends 'audio' | 'video', A extends Timeline>(
  item: StudioTrack<K, A>,
  language: string,
  primary: string
) {
  const { default: base, localizations, ...metadata } = item
  const translated = localizations[language]
  const asset = translated?.asset ?? base.asset
  const chapters = asset.chapters.map(({ start, label, translations }) => ({
    start,
    label: translations?.[language] ?? label
  }))
  return {
    ...metadata,
    ...base,
    ...translated,
    language,
    assetLanguage: translated?.asset ? language : primary,
    asset: { ...asset, chapters }
  }
}
export function promoteTrack<K extends 'audio' | 'video', A extends Timeline>(
  item: StudioTrack<K, A>,
  from: string,
  to: string
): StudioTrack<K, A> {
  if (from === to) return item
  const translation = item.localizations[to]
  const localizations = { ...item.localizations }
  const prior: TrackVersion<A> = {}
  const base = { ...item.default, ...translation }
  if (translation?.asset) prior.asset = item.default.asset
  else if (base.asset.chapters.some((c) => c.translations?.[to])) {
    base.asset = {
      ...base.asset,
      chapters: base.asset.chapters.map((c) => {
        const labels = { ...c.translations }
        if (!labels[to]) return c
        const label = labels[to]
        delete labels[to]
        return { start: c.start, label, translations: { ...labels, [from]: c.label } }
      })
    }
  } else if (!translation) return item
  for (const key of trackFields)
    if (translation?.[key] !== undefined) prior[key] = item.default[key] ?? ''
  if (Object.keys(prior).length) localizations[from] = prior
  delete localizations[to]
  return { ...item, default: base, localizations, updatedAt: new Date().toISOString() }
}
export function matchesTrack(
  item: StudioTrack<'audio' | 'video', Timeline>,
  search: string,
  tag = ''
) {
  const match = (s: string) => s.toLowerCase().includes(search.trim().toLowerCase())
  return (
    (!tag || item.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) &&
    [
      item.name,
      ...item.tags,
      item.credit ?? '',
      ...[item.default, ...Object.values(item.localizations)].flatMap((v) => [
        v.title ?? '',
        v.description ?? ''
      ]),
      ...trackAssets(item).flatMap((a) =>
        a.chapters.flatMap((c) => [c.label, ...Object.values(c.translations ?? {})])
      )
    ].some(match)
  )
}
