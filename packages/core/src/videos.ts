import type { StudioImage, Variant } from './images.ts'

export interface VideoFile extends Omit<Variant, 'mimeType'> {
  mimeType: 'video/mp4' | 'video/webm'
  duration: number
  bitrate: number
  codecs: string
}
export interface Chapter {
  start: number
  label: string
  translations?: Record<string, string>
}
export type VideoAsset = {
  poster?: { id: string }
  chapters: Chapter[]
} & (
  | { source: 'file'; variants: VideoFile[]; duration: number }
  | { source: 'youtube'; youtubeId: string }
)

export const videoFields = ['title', 'description'] as const
export type VideoVersion = { title?: string; description?: string; asset?: VideoAsset }
export interface StudioVideo extends Omit<StudioImage, 'type' | 'default' | 'localizations'> {
  type: 'video'
  default: VideoVersion & { asset: VideoAsset }
  localizations: Record<string, VideoVersion>
}
export const videoAssets = (video: StudioVideo) =>
  [video.default, ...Object.values(video.localizations)].flatMap((v) => (v.asset ? [v.asset] : []))
export const videoFiles = (video: StudioVideo) =>
  videoAssets(video).flatMap((a) => (a.source === 'file' ? a.variants : []))
export function resolveVideo(video: StudioVideo, language: string, primary: string) {
  const { default: base, localizations, ...metadata } = video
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
export function promoteVideo(video: StudioVideo, from: string, to: string): StudioVideo {
  if (from === to) return video
  const translation = video.localizations[to]
  const localizations = { ...video.localizations }
  const prior: VideoVersion = {}
  const base = { ...video.default, ...translation }
  if (translation?.asset) prior.asset = video.default.asset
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
  } else if (!translation) return video
  for (const key of videoFields)
    if (translation?.[key] !== undefined) prior[key] = video.default[key] ?? ''
  if (Object.keys(prior).length) localizations[from] = prior
  delete localizations[to]
  return { ...video, default: base, localizations, updatedAt: new Date().toISOString() }
}
export function matchesVideo(video: StudioVideo, search: string, tag = '') {
  const match = (s: string) => s.toLowerCase().includes(search.trim().toLowerCase())
  return (
    (!tag || video.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) &&
    [
      video.name,
      ...video.tags,
      video.credit ?? '',
      ...[video.default, ...Object.values(video.localizations)].flatMap((v) => [
        v.title ?? '',
        v.description ?? ''
      ]),
      ...videoAssets(video).flatMap((a) =>
        a.chapters.flatMap((c) => [c.label, ...Object.values(c.translations ?? {})])
      )
    ].some(match)
  )
}
export function youtubeId(input: string) {
  const valid = (id: string) => (/^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null)
  if (valid(input)) return input
  const url = URL.parse(input)
  if (
    !url ||
    !['https:', 'http:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port
  )
    return null
  const host = url.hostname.replace(/^(www|m)\./, '')
  if (host === 'youtu.be') return valid(url.pathname.slice(1))
  if (!['youtube.com', 'youtube-nocookie.com'].includes(host)) return null
  if (url.pathname === '/watch') return valid(url.searchParams.get('v') ?? '')
  return valid(url.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]+)\/?$/)?.[1] ?? '')
}
