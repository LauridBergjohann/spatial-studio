import sharp from 'sharp'
import { randomUUID } from 'node:crypto'
import {
  textFields,
  type StudioImage,
  type ImageAsset,
  type ImageText,
  type Variant
} from '@spatial-studio/core/images'

export class InvalidImage extends Error {}
const invalid = (message: string): never => {
  throw new InvalidImage(message)
}

export async function inspectFile(file: File) {
  if (file.size > 20 * 1024 * 1024) invalid('Each image must be 20 MB or smaller.')
  const bytes = Buffer.from(await file.arrayBuffer())
  try {
    const input = sharp(bytes, { limitInputPixels: 50000000, failOn: 'warning' })
    const meta = await input.metadata()
    const format = meta.format === 'heif' && meta.compression === 'av1' ? 'avif' : meta.format
    if (!['jpeg', 'webp', 'avif', 'png'].includes(format) || (meta.pages ?? 1) > 1) throw Error()
    // Validate pixel data as well as the header. Keep the uploaded bytes unchanged.
    await input.resize(1, 1).raw().toBuffer()
    const { width, height } = meta.autoOrient
    const variant: Variant = {
      id: randomUUID(),
      mimeType: ('image/' + format) as Variant['mimeType'],
      width,
      height,
      size: file.size
    }
    return { variant, bytes }
  } catch {
    return invalid(
      'Choose a valid, single-frame JPEG, PNG, WebP or AVIF image up to 50 megapixels.'
    )
  }
}

export async function editImage(form: FormData, languages: string[], previous?: StudioImage) {
  const string = (key: string, max = 200) => {
    const value = String(form.get(key) ?? '').trim()
    if (value.length > max || value.includes('\0'))
      invalid('Check the length and content of ' + key + '.')
    return value
  }
  const name = string('name', 100)
  const language = string('lang')
  const primary = language === languages[0]
  if (!name || !languages.includes(language) || (!previous && !primary))
    invalid('Choose a name and a valid language.')
  const license = string('license')
  const url = string('licenseUrl', 2048)
  if (url && (!license || !['https:', 'http:'].includes(URL.parse(url)?.protocol ?? '')))
    invalid('Enter a license name and a valid HTTP or HTTPS link.')
  const tags = [
    ...new Set(
      string('tags', 1000)
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    )
  ]
  const texts: ImageText = {}
  for (const key of textFields) {
    if (primary || form.has(key)) texts[key] = string(key, key === 'description' ? 4000 : 500)
  }
  const original = primary ? previous?.default : previous?.localizations[language]
  const uploads = form
    .getAll('files')
    .filter((file): file is File => file instanceof File && file.size > 0)
  const remove = form.getAll('removeVariant')
  if (uploads.reduce((n, f) => n + f.size, 0) > 30 * 1024 * 1024)
    invalid('Upload up to 30 MB per save.')
  const pending: Awaited<ReturnType<typeof inspectFile>>[] = []
  let asset: ImageAsset | undefined
  if (primary || !form.has('inheritAsset')) {
    const variants = (original?.asset?.variants ?? []).filter((v) => !remove.includes(v.id))
    if (variants.length + uploads.length > 24)
      invalid('Use up to 24 variants per image and language.')
    for (const file of uploads) {
      const upload = await inspectFile(file)
      const v = upload.variant
      if (
        variants.some(
          (other) =>
            other.width === v.width && other.height === v.height && other.mimeType === v.mimeType
        )
      )
        invalid(
          'This format and resolution already exist. Remove the old variant before replacing it.'
        )
      pending.push(upload)
      variants.push(v)
    }
    if (!variants.length)
      invalid(primary ? 'Add at least one image file.' : 'Add a file or use the default image.')
    const point = (key: string) => {
      const n = Number(form.get(key) ?? 50)
      if (!Number.isFinite(n) || n < 0 || n > 100)
        invalid('Focal point must be between 0 and 100%.')
      return n / 100
    }
    asset = { variants, focalPoint: { x: point('x'), y: point('y') } }
  }
  const now = new Date().toISOString()
  const localizations = { ...previous?.localizations }
  if (!primary) {
    if (asset || Object.keys(texts).length)
      localizations[language] = { ...texts, ...(asset ? { asset } : {}) }
    else delete localizations[language]
  }
  const image: StudioImage = {
    id: previous?.id ?? randomUUID(),
    type: 'image',
    name,
    tags,
    credit: string('credit') || null,
    license: license ? { name: license, ...(url ? { url } : {}) } : null,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    default: primary ? { ...texts, asset: asset! } : previous!.default,
    localizations
  }
  return { image, pending }
}
