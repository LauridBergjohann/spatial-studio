import { randomUUID } from 'node:crypto'
import { BlobSource, Input, MP4, WEBM } from 'mediabunny'
import type { StudioImage } from '@spatial-studio/core/images'
import {
  videoFields,
  youtubeId,
  type VideoFile,
  type StudioVideo,
  type VideoAsset,
  type VideoVersion,
  type Chapter
} from '@spatial-studio/core/videos'

export class InvalidVideo extends Error {}
const invalid = (message: string): never => {
  throw new InvalidVideo(message)
}

export async function inspectVideo(file: File): Promise<VideoFile> {
  const input = new Input({ source: new BlobSource(file), formats: [MP4, WEBM] })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.getCodec())) throw Error()
    const format = await input.getFormat()
    const duration = await track.computeDuration()
    const width = await track.getDisplayWidth(),
      height = await track.getDisplayHeight()
    if (
      !Number.isFinite(duration) ||
      duration <= 0 ||
      width < 1 ||
      height < 1 ||
      (await track.getFirstTimestampOrNull()) === null
    )
      throw Error()
    return {
      id: randomUUID(),
      mimeType: format === MP4 ? 'video/mp4' : 'video/webm',
      width,
      height,
      size: file.size,
      duration,
      bitrate: Math.round((file.size * 8) / duration),
      codecs: (await track.getCodecParameterString()) ?? String(await track.getCodec())
    }
  } catch {
    return invalid('Choose a valid MP4 or WebM file with a readable video track.')
  } finally {
    input.dispose()
  }
}

export function readChapters(form: FormData, previous: Chapter[], duration?: number) {
  const times = form.getAll('start')
  const labels = form.getAll('chapter')
  const indices = form.getAll('originalChapter')
  if (times.length !== labels.length || times.length > 500) invalid('Check the chapter list.')
  let last = -1
  return times.map((value, i): Chapter => {
    const label = String(labels[i]).trim(),
      start = Number(value)
    if (
      !label ||
      label.length > 160 ||
      !String(value).trim() ||
      !Number.isFinite(start) ||
      start <= last ||
      (!i && start !== 0) ||
      (duration !== undefined && start >= duration)
    )
      invalid(
        'Give each chapter a title. Start at 0 seconds and increase start times within the video duration.'
      )
    last = start
    const original = indices.length
      ? previous[Number(indices[i])]
      : previous.find((c) => c.start === start)
    const translations = original?.translations
    return { start, label, ...(translations && { translations }) }
  })
}
export async function editVideo(
  form: FormData,
  languages: string[],
  images: StudioImage[],
  previous?: StudioVideo
) {
  const text = (key: string, max = 500) => {
    const value = String(form.get(key) ?? '').trim()
    if (value.length > max || value.includes('\0')) invalid('Check ' + key + '.')
    return value
  }
  const name = text('name', 100),
    lang = text('lang', 100)
  const primary = languages[0] === lang
  if (!name || !languages.includes(lang) || (!previous && !primary))
    invalid('Choose a name and a valid language.')
  const old = primary ? previous?.default : previous?.localizations[lang]
  const localizations = { ...previous?.localizations }
  const version: VideoVersion = {}
  for (const key of videoFields)
    if (primary || form.has(key)) version[key] = text(key, key === 'title' ? 500 : 4000)
  const pending: { variant: VideoFile; file: File }[] = []
  let base = previous?.default
  if (!primary && form.has('inheritAsset')) {
    if (!base) throw new InvalidVideo('Save a default version first.')
    const labels = form.getAll('translation')
    const chapters = base.asset.chapters.map((chapter, i) => {
      const translations = { ...chapter.translations }
      const label = String(labels[i] ?? '').trim()
      if (label.length > 160) invalid('Chapter titles may contain up to 160 characters.')
      if (label) translations[lang] = label
      else delete translations[lang]
      return {
        start: chapter.start,
        label: chapter.label,
        ...(Object.keys(translations).length > 0 && { translations })
      }
    })
    base = { ...base, asset: { ...base.asset, chapters } }
  } else {
    const posterId = text('poster')
    if (posterId && !images.some((i) => i.id === posterId))
      invalid('Choose a poster from this project.')
    const poster = posterId ? { id: posterId } : undefined
    const source = text('source')
    let asset: VideoAsset
    if (source === 'youtube') {
      const id = youtubeId(text('youtube', 2048))
      if (!id) throw new InvalidVideo('Enter a YouTube video URL or an 11-character video ID.')
      asset = {
        source,
        youtubeId: id,
        poster,
        chapters: readChapters(form, old?.asset?.chapters ?? [])
      }
    } else if (source === 'file') {
      const remove = form.getAll('removeVariant')
      const variants =
        old?.asset?.source === 'file'
          ? old.asset.variants.filter((v) => !remove.includes(v.id))
          : []
      const files = form.getAll('files').filter((f): f is File => f instanceof File && f.size > 0)
      if (files.reduce((sum, file) => sum + file.size, 0) > 128 * 1024 * 1024)
        invalid('Upload up to 128 MB per save.')
      if (variants.length + files.length > 12) invalid('Use up to 12 video variants.')
      for (const file of files) {
        const variant = await inspectVideo(file)
        if (
          variants.some(
            (v) =>
              v.width === variant.width &&
              v.height === variant.height &&
              v.mimeType === variant.mimeType &&
              v.codecs === variant.codecs
          )
        )
          invalid('Remove the existing version before replacing this format and resolution.')
        variants.push(variant)
        pending.push({ variant, file })
      }
      if (!variants.length) invalid('Add a video file or choose YouTube.')
      const duration = Math.min(...variants.map((v) => v.duration))
      if (variants.some((v) => v.duration - duration > 0.5))
        invalid('All file variants must use the same cut of the video.')
      asset = {
        source,
        variants,
        duration,
        poster,
        chapters: readChapters(form, old?.asset?.chapters ?? [], duration)
      }
    } else throw new InvalidVideo('Choose File or YouTube.')
    version.asset = asset
    if (primary) base = { ...version, asset }
  }
  if (!primary) {
    if (Object.keys(version).length) localizations[lang] = version
    else delete localizations[lang]
  }
  const license = text('license', 200),
    url = text('licenseUrl', 2048)
  if (url && (!license || !['https:', 'http:'].includes(URL.parse(url)?.protocol ?? '')))
    invalid('Enter a license name and a valid HTTP or HTTPS link.')
  const now = new Date().toISOString()
  const video: StudioVideo = {
    id: previous?.id ?? randomUUID(),
    type: 'video',
    name,
    tags: [
      ...new Set(
        text('tags', 1000)
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      )
    ],
    credit: text('credit', 200) || null,
    license: license ? { name: license, ...(url && { url }) } : null,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    default: base!,
    localizations
  }
  return { video, pending }
}
