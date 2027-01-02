import assert from 'node:assert/strict'
import { test } from 'node:test'
import sharp from 'sharp'
import { editImage, inspectFile } from '../apps/studio/src/lib/server/image.ts'
import { imageChanges, resolveImage, variants, promoteLanguage } from '@spatial-studio/core/images'
import { mediaResponse } from '@spatial-studio/content-api/images'
import { contentSpec, mediaPath } from '@spatial-studio/content-api/openapi'
import { copyMedia } from '@spatial-studio/publishing'

const languages = ['en', 'de', 'fr']
const project = { languages, name: 'Website' }
const form = (lang: string) => {
  const data = new FormData()
  data.set('name', 'Forest')
  data.set('lang', lang)
  data.set('tags', 'forest, hiking')
  return data
}
async function file(width = 10, format: 'png' | 'webp' | 'jpeg' | 'avif' = 'png') {
  const bytes = await sharp({ create: { width, height: 8, channels: 3, background: '#788854' } })
    .toFormat(format)
    .toBuffer()
  return new File([new Uint8Array(bytes)], 'upload.bin', { type: 'application/octet-stream' })
}
async function fixture() {
  const fields = form('en')
  fields.set('alt', 'Pines')
  fields.set('title', 'Green')
  fields.append('files', await file())
  fields.append('files', await file(30, 'webp'))
  return (await editImage(fields, languages)).image
}

test('detect image bytes, reject malformed or duplicate files and untrusted IDs', async () => {
  for (const format of ['avif', 'jpeg', 'png', 'webp'] as const) {
    const { variant } = await inspectFile(await file(20, format))
    assert.equal(variant.mimeType, 'image/' + format)
    assert.equal(variant.width, 20)
    assert.equal(variant.height, 8)
  }
  await assert.rejects(inspectFile(new File(['<svg/>'], 'abc.png', { type: 'image/png' })))
  const image = await fixture()
  const fields = form('en')
  fields.set('files', await file())
  await assert.rejects(editImage(fields, languages, image), /already exist/)
  fields.set('removeVariant', variants(image)[0].id)
  fields.set('imageId', 'forged')
  const edited = await editImage(fields, languages, image)
  assert.equal(edited.image.id, image.id)
  assert.equal(variants(edited.image).length, 2)
  assert.ok(!variants(edited.image).some((v) => v.id === variants(image)[0].id))
  fields.set('x', '500')
  await assert.rejects(editImage(fields, languages, image), /Focal/)
})

test('localized text inherits independently, empty alt survives and localized motifs replace every variant', async () => {
  const base = await fixture()
  const de = form('de')
  de.set('files', await file(25))
  de.set('alt', '')
  const localized = (await editImage(de, languages, base)).image
  const fr = form('fr')
  fr.set('alt', 'Pins')
  fr.set('inheritAsset', 'on')
  const image = (await editImage(fr, languages, localized)).image
  const swapped = promoteLanguage(image, 'en', 'de')
  assert.equal(swapped.default.alt, '')
  assert.equal(swapped.default.asset.variants.length, 1)
  assert.equal(swapped.localizations.en.alt, 'Pines')
  assert.equal(swapped.localizations.en.asset?.variants.length, 2)
  assert.equal(swapped.localizations.de, undefined)
  assert.deepEqual(
    variants(swapped)
      .map((v) => v.id)
      .sort(),
    variants(image)
      .map((v) => v.id)
      .sort()
  )
  const german = resolveImage(image, 'de', 'en')
  const french = resolveImage(image, 'fr', 'en')
  assert.equal(german.title, 'Green')
  assert.equal(german.alt, '')
  assert.equal(german.asset.variants.length, 1)
  assert.equal(german.assetLanguage, 'de')
  assert.equal(french.assetLanguage, 'en')
  assert.equal(french.asset.variants.length, 2)
  assert.equal(french.alt, 'Pins')
  assert.equal(imageChanges([image], [])[0].kind, 'Added')
  assert.equal(imageChanges([], [image])[0].kind, 'Removed')
  assert.deepEqual(imageChanges([image], [image]), [])
  await copyMedia(
    'default',
    { images: [image], videos: [], audio: [] },
    { images: [localized], videos: [], audio: [] },
    {}
  )
})

test('API returns scoped file links, filters and release metadata and checks membership before storage access', async () => {
  const image = await fixture()
  const library = { images: [image], project, releaseId: crypto.randomUUID() }
  const read = async () => {
    throw Error('Storage unavailable')
  }
  const api = (path = '', query = '', live = false) =>
    mediaResponse(
      new URL('https://content.example' + mediaPath + query),
      path,
      'default',
      library,
      read,
      live
    )
  const list = await (await api('', '?tag=HIKING&search=pines&limit=1')).json()
  assert.equal(list.pagination.total, 1)
  assert.match(list.items[0].default.asset.variants[0].url, /\?project=default$/)
  assert.equal((await (await api('', '?offset=1')).json()).items.length, 0)
  const response = await api(image.id, '?lang=de', true)
  assert.equal(response.headers.get('x-spatial-release'), library.releaseId)
  const item = await response.json()
  assert.equal(item.assetLanguage, 'en')
  assert.ok(!item.asset.variants[0].url.includes('?'))
  assert.equal((await api('', '?lang=es')).status, 400)
  assert.equal((await api('', '?limit=101')).status, 400)
  assert.equal((await api('files/' + crypto.randomUUID())).status, 404)
  assert.equal((await api('files/' + variants(image)[0].id)).status, 503)
  assert.equal((await api('missing')).status, 404)
  for (const env of ['authoring', 'production'] as const)
    assert.ok(Object.keys(contentSpec(env).paths).includes(mediaPath + '/{id}'))
})
