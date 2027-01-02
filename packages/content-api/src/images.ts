import {
  audioFiles,
  resolveTrack,
  matchesTrack,
  type StudioAudio,
  type AudioAsset,
  type AudioFile
} from '@spatial-studio/core/tracks'
import { isUuid, type General } from '@spatial-studio/core'
import {
  matchesImage,
  resolveImage,
  variants,
  type StudioImage,
  type ImageAsset,
  type Variant
} from '@spatial-studio/core/images'
import {
  resolveVideo,
  videoFiles,
  type StudioVideo,
  type VideoAsset,
  type VideoFile
} from '@spatial-studio/core/videos'
import { mediaPath } from './openapi.ts'

type Library = {
  project: General
  images: StudioImage[]
  audio?: StudioAudio[]
  videos?: StudioVideo[]
  releaseId?: string
}
type ReadFile = (
  file: Variant | VideoFile | AudioFile,
  range?: string
) => Promise<ReadableStream<Uint8Array>>
export function filePath(id: string, project?: string) {
  return mediaPath + '/files/' + id + (project ? '?project=' + project : '')
}

function byteRange(value: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value)
  if (!match || (!match[1] && !match[2])) return null
  const first = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const last = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  return first > last ? null : { first, last }
}

export async function mediaResponse(
  url: URL,
  path: string,
  project: string,
  library: Library | null,
  read: ReadFile,
  production = false,
  range: string | null = null
) {
  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff'
  })
  if (production) headers.set('X-Spatial-Project', project)
  if (library?.releaseId) headers.set('X-Spatial-Release', library.releaseId)
  const json = (data: unknown, status = 200) => Response.json(data, { headers, status })
  const missing = () => json({ error: 'Media not found.' }, 404)
  if (!library)
    return json({ error: production ? 'No published release.' : 'Unknown project.' }, 404)
  const {
    images,
    videos = [],
    audio = [],
    project: { languages }
  } = library
  const q = url.searchParams
  if (path.startsWith('files/')) {
    const id = path.slice(6)
    if (!isUuid(id)) return missing()
    const file =
      images.flatMap(variants).find((v) => v.id === id) ??
      videos.flatMap(videoFiles).find((v) => v.id === id) ??
      audio.flatMap(audioFiles).find((v) => v.id === id)
    if (!file) return missing()
    const bounds = range ? byteRange(range, file.size) : null
    headers.set('Accept-Ranges', 'bytes')
    if (range && !bounds) {
      headers.set('Content-Range', 'bytes */' + file.size)
      return new Response(null, { status: 416, headers })
    }
    try {
      const stream = await read(
        file,
        bounds ? 'bytes=' + bounds.first + '-' + bounds.last : undefined
      )
      if (bounds)
        headers.set('Content-Range', 'bytes ' + bounds.first + '-' + bounds.last + '/' + file.size)
      headers.set('Content-Type', file.mimeType)
      headers.set('Content-Length', String(bounds ? bounds.last - bounds.first + 1 : file.size))
      headers.set('Content-Security-Policy', "default-src 'none'; sandbox")
      if (production) headers.set('Cache-Control', 'public, max-age=0, must-revalidate')
      return new Response(stream, { headers, status: bounds ? 206 : 200 })
    } catch {
      return json({ error: 'Media storage unavailable.' }, 503)
    }
  }
  const lang = q.get('lang')
  if (lang !== null && !languages.includes(lang))
    return json({ error: 'Unknown project language.' }, 400)
  const fileUrl = (v: Variant | VideoFile | AudioFile) => ({
    ...v,
    url: new URL(filePath(v.id, production ? undefined : project), url.origin).href
  })
  const asset = (a: ImageAsset | VideoAsset | AudioAsset): unknown => {
    if (!('source' in a)) return { ...a, variants: a.variants.map(fileUrl) }
    const poster =
      q.get('expand') === 'poster' && 'poster' in a && a.poster
        ? images.find((i) => i.id === a.poster?.id)
        : null
    return {
      ...a,
      ...(poster && { poster: render(poster) }),
      ...(a.source === 'file' && { variants: a.variants.map(fileUrl) })
    }
  }
  function render(item: StudioImage | StudioVideo | StudioAudio): unknown {
    if (lang) {
      const localized =
        item.type === 'video'
          ? resolveVideo(item, lang, languages[0])
          : item.type === 'audio'
            ? resolveTrack(item, lang, languages[0])
            : resolveImage(item, lang, languages[0])
      return { ...localized, asset: asset(localized.asset) }
    }
    return {
      ...item,
      default: { ...item.default, asset: asset(item.default.asset) },
      localizations: Object.fromEntries(
        Object.entries(item.localizations).map(([k, l]) => [
          k,
          l.asset ? { ...l, asset: asset(l.asset) } : l
        ])
      )
    }
  }
  const media = [...images, ...videos, ...audio]
  if (path) {
    const item = media.find((i) => i.id === path)
    return item ? json(render(item)) : missing()
  }
  const limit = Number(q.get('limit') ?? 20),
    offset = Number(q.get('offset') ?? 0)
  if (
    !Number.isSafeInteger(limit) ||
    !Number.isSafeInteger(offset) ||
    limit < 1 ||
    limit > 100 ||
    offset < 0
  )
    return json({ error: 'Expected limit 1–100 and a non-negative offset.' }, 400)
  const type = q.get('type')
  if (type !== null && !['image', 'video', 'audio'].includes(type))
    return json({ error: 'Choose image, video or audio.' }, 400)
  const search = q.get('search') ?? '',
    tag = q.get('tag') ?? ''
  const results = media
    .filter(
      (i) =>
        (!type || type === i.type) &&
        (i.type === 'image' ? matchesImage(i, search, tag) : matchesTrack(i, search, tag))
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))
  return json({
    items: results.slice(offset, offset + limit).map(render),
    pagination: { total: results.length, limit, offset }
  })
}
