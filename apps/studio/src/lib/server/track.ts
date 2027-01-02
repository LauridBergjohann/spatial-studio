import { randomUUID } from 'node:crypto'
import {
  trackFields,
  type StudioTrack,
  type TrackVersion,
  type Chapter
} from '@spatial-studio/core/tracks'

export class InvalidTrack extends Error {}
export const invalid = (message: string): never => {
  throw new InvalidTrack(message)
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
        'Give each chapter a title. Start at 0 seconds and increase start times within the recording duration.'
      )
    last = start
    const original = indices.length
      ? previous[Number(indices[i])]
      : previous.find((c) => c.start === start)
    const translations = original?.translations
    return { start, label, ...(translations && { translations }) }
  })
}

type Timeline = { chapters: Chapter[] }
export type Upload = { variant: { id: string; mimeType: string }; file: File }

export async function editTrack<K extends 'audio' | 'video', A extends Timeline>(
  type: K,
  form: FormData,
  languages: string[],
  previous: StudioTrack<K, A> | undefined,
  create: (fields: {
    old?: A
    text: (key: string, max?: number) => string
    pending: Upload[]
  }) => Promise<A>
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
  const version: TrackVersion<A> = {}
  for (const key of trackFields)
    if (primary || form.has(key)) version[key] = text(key, key === 'title' ? 500 : 4000)
  const pending: Upload[] = []
  let base = previous?.default
  if (!primary && form.has('inheritAsset')) {
    if (!base) throw new InvalidTrack('Save a default version first.')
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
    const asset = await create({ old: old?.asset, text, pending })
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
  const item: StudioTrack<K, A> = {
    id: previous?.id ?? randomUUID(),
    type,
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
  return { item, pending }
}

export async function fileVariants<F extends { id: string; mimeType: string; duration: number }>(
  form: FormData,
  previous: F[],
  previousChapters: Chapter[],
  pending: Upload[],
  inspect: (file: File) => Promise<F>,
  duplicate: (a: F, b: F) => boolean
) {
  const remove = form.getAll('removeVariant')
  const variants = previous.filter((v) => !remove.includes(v.id))
  const files = form.getAll('files').filter((f): f is File => f instanceof File && f.size > 0)
  if (files.reduce((sum, file) => sum + file.size, 0) > 128 * 1024 * 1024)
    invalid('Upload up to 128 MB per save.')
  if (variants.length + files.length > 12) invalid('Use up to 12 file variants.')
  for (const file of files) {
    const variant = await inspect(file)
    if (variants.some((v) => duplicate(v, variant)))
      invalid('Remove the existing version before replacing this format and quality.')
    variants.push(variant)
    pending.push({ variant, file })
  }
  if (!variants.length) invalid('Add a media file.')
  const duration = Math.min(...variants.map((v) => v.duration))
  if (variants.some((v) => v.duration - duration > 0.5))
    invalid('All file variants must use the same cut of the recording.')
  return { duration, variants, chapters: readChapters(form, previousChapters, duration) }
}
