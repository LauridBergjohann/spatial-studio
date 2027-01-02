export interface Variant {
  id: string
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif'
  width: number
  height: number
  size: number
}
export interface ImageAsset {
  focalPoint: { x: number; y: number }
  variants: Variant[]
}
export const textFields = ['title', 'alt', 'caption', 'description'] as const
export type ImageText = Partial<Record<(typeof textFields)[number], string>>
export type Localization = ImageText & { asset?: ImageAsset }
export interface StudioImage {
  id: string
  type: 'image'
  name: string
  tags: string[]
  credit: string | null
  license: { name: string; url?: string } | null
  createdAt: string
  updatedAt: string
  default: ImageText & { asset: ImageAsset }
  localizations: Record<string, Localization>
}
export function variants(image: StudioImage) {
  return [image.default, ...Object.values(image.localizations)].flatMap(
    (l) => l.asset?.variants ?? []
  )
}

export function resolveImage(image: StudioImage, language: string, primary: string) {
  const { default: base, localizations, ...metadata } = image
  const translated = localizations[language]
  return {
    ...metadata,
    ...base,
    ...translated,
    language,
    assetLanguage: translated?.asset ? language : primary
  }
}

// Preserve the prior default where the new default overrides it.
export function promoteLanguage(image: StudioImage, from: string, to: string): StudioImage {
  const translation = image.localizations[to]
  if (from === to || !translation) return image
  const localizations = { ...image.localizations }
  const old: Localization = {}
  if (translation.asset) old.asset = image.default.asset
  for (const key of textFields)
    if (translation[key] !== undefined) old[key] = image.default[key] ?? ''
  localizations[from] = old
  delete localizations[to]
  return {
    ...image,
    default: { ...image.default, ...translation },
    localizations,
    updatedAt: new Date().toISOString()
  }
}

export function imageChanges(images: StudioImage[], published: StudioImage[]) {
  const live = new Map(published.map((i) => [i.id, i]))
  const changes: { id: string; name: string; kind: string }[] = []
  for (const image of images) {
    const old = live.get(image.id)
    if (old?.updatedAt !== image.updatedAt)
      changes.push({ id: image.id, name: image.name, kind: old ? 'Changed' : 'Added' })
    live.delete(image.id)
  }
  for (const image of live.values())
    changes.push({ id: image.id, name: image.name, kind: 'Removed' })
  return changes
}

export function matchesImage(image: StudioImage, search: string, tag = '') {
  const match = (s: string) => s.toLowerCase().includes(search.trim().toLowerCase())
  return (
    (!tag || image.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) &&
    [
      image.name,
      ...image.tags,
      image.credit ?? '',
      ...[image.default, ...Object.values(image.localizations)].flatMap((l) =>
        textFields.map((k) => l[k] ?? '')
      )
    ].some(match)
  )
}
