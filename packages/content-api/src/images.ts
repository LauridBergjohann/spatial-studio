import { isUuid, type General } from '@spatial-studio/core'
import {
  matchesImage,
  resolveImage,
  variants,
  type StudioImage,
  type ImageAsset,
  type Variant
} from '@spatial-studio/core/images'
import { mediaPath } from './openapi.ts'

type Library = { project: General; images: StudioImage[]; releaseId?: string }
type ReadFile = (file: Variant) => Promise<ReadableStream<Uint8Array>>

export function filePath(id: string, project?: string) {
  return mediaPath + '/files/' + id + (project ? '?project=' + project : '')
}

export async function mediaResponse(
  url: URL,
  path: string,
  project: string,
  library: Library | null,
  read: ReadFile,
  production = false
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
    project: { languages }
  } = library
  const q = url.searchParams
  if (path.startsWith('files/')) {
    const id = path.slice(6)
    if (!isUuid(id)) return missing()
    const file = images.flatMap(variants).find((v) => v.id === id)
    if (!file) return missing()
    try {
      const stream = await read(file)
      headers.set('Content-Type', file.mimeType)
      headers.set('Content-Length', String(file.size))
      headers.set('Content-Security-Policy', "default-src 'none'; sandbox")
      if (production) headers.set('Cache-Control', 'public, max-age=0, must-revalidate')
      return new Response(stream, { headers })
    } catch {
      return json({ error: 'Image storage unavailable.' }, 503)
    }
  }
  const lang = q.get('lang')
  if (lang !== null && !languages.includes(lang))
    return json({ error: 'Unknown project language.' }, 400)
  const asset = (a: ImageAsset) => ({
    ...a,
    variants: a.variants.map((v) => ({
      ...v,
      url: new URL(filePath(v.id, production ? undefined : project), url.origin).href
    }))
  })
  function render(image: StudioImage) {
    if (lang) {
      const localized = resolveImage(image, lang, languages[0])
      return { ...localized, asset: asset(localized.asset) }
    }
    return {
      ...image,
      default: { ...image.default, asset: asset(image.default.asset) },
      localizations: Object.fromEntries(
        Object.entries(image.localizations).map(([k, l]) => [
          k,
          l.asset ? { ...l, asset: asset(l.asset) } : l
        ])
      )
    }
  }
  if (path) {
    const item = images.find((i) => i.id === path)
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
  if (q.has('type') && q.get('type') !== 'image')
    return json({ error: 'Only image is supported.' }, 400)
  const results = images.filter((i) => matchesImage(i, q.get('search') ?? '', q.get('tag') ?? ''))
  return json({
    items: results.slice(offset, offset + limit).map(render),
    pagination: { total: results.length, limit, offset }
  })
}
