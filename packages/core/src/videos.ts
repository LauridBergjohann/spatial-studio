import type { Variant } from './images.ts'
import { trackAssets, type Chapter, type StudioTrack, type TrackVersion } from './tracks.ts'
export {
  type Chapter,
  trackFields as videoFields,
  resolveTrack as resolveVideo,
  promoteTrack as promoteVideo,
  matchesTrack as matchesVideo
} from './tracks.ts'

export interface VideoFile extends Omit<Variant, 'mimeType'> {
  mimeType: 'video/mp4' | 'video/webm'
  duration: number
  bitrate: number
  codecs: string
}
export type VideoAsset = {
  poster?: { id: string }
  chapters: Chapter[]
} & (
  | { source: 'file'; variants: VideoFile[]; duration: number }
  | { source: 'youtube'; youtubeId: string }
)

export type VideoVersion = TrackVersion<VideoAsset>
export type StudioVideo = StudioTrack<'video', VideoAsset>
export const videoAssets = (video: StudioVideo) => trackAssets(video)
export const videoFiles = (video: StudioVideo) =>
  videoAssets(video).flatMap((a) => (a.source === 'file' ? a.variants : []))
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
