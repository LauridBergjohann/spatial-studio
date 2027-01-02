import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { mediaResponse } from '@spatial-studio/content-api/images'
import { contentSpec } from '@spatial-studio/content-api/openapi'
import { type StudioImage } from '@spatial-studio/core/images'
import {
  type StudioVideo,
  promoteVideo,
  resolveVideo,
  youtubeId
} from '@spatial-studio/core/videos'
import { review, selection, type Snapshot } from '@spatial-studio/core/review'
import { editVideo, readChapters, inspectVideo } from '../apps/studio/src/lib/server/video.ts'

const project = { name: 'Tour', languages: ['en', 'de', 'fr'] }
const metadata = {
  name: 'Garden',
  tags: ['garden'],
  credit: null,
  license: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z'
}
const image: StudioImage = {
  ...metadata,
  id: randomUUID(),
  type: 'image',
  default: {
    alt: 'Garden',
    asset: {
      focalPoint: { x: 0.5, y: 0.5 },
      variants: [{ id: randomUUID(), mimeType: 'image/png', size: 10, width: 20, height: 30 }]
    }
  },
  localizations: { de: { alt: 'Garten' } }
}
const file = {
  id: randomUUID(),
  mimeType: 'video/webm' as const,
  size: 500,
  width: 320,
  height: 180,
  duration: 20,
  codecs: 'vp8',
  bitrate: 200
}
const clip: StudioVideo = {
  ...metadata,
  id: randomUUID(),
  type: 'video',
  default: {
    title: 'Tour',
    asset: {
      source: 'file',
      duration: 20,
      poster: { id: image.id },
      variants: [file],
      chapters: [{ label: 'Start', start: 0 }]
    }
  },
  localizations: {}
}
const draft: Snapshot = { project, audio: [], images: [image], videos: [clip] }
const empty: Snapshot = { project, audio: [], images: [], videos: [] }
function form(lang = 'en') {
  const f = new FormData()
  for (const [key, value] of Object.entries({
    name: 'Walk',
    lang,
    source: 'youtube',
    youtube: 'https://youtu.be/abcd1234XYZ?t=3',
    poster: image.id
  }))
    f.set(key, value)
  f.append('start', '0')
  f.append('chapter', 'Entrance')
  f.append('start', '1.75')
  f.append('chapter', 'Path')
  return f
}
test('YouTube stores only an ID, accepts exact providers and rejects invalid posters and disguised uploads', async () => {
  for (const value of [
    'abcd1234XYZ',
    'https://youtube.com/watch?v=abcd1234XYZ',
    'https://www.youtube-nocookie.com/embed/abcd1234XYZ',
    'https://youtube.com/shorts/abcd1234XYZ'
  ])
    assert.equal(youtubeId(value), 'abcd1234XYZ')
  for (const value of [
    '<iframe>',
    'bad',
    'https://youtu.be.example/abcd1234XYZ',
    'https://example.com@youtube.com/watch?v=abcd1234XYZ',
    'javascript:alert(1)'
  ])
    assert.equal(youtubeId(value), null)
  const { video, pending } = await editVideo(form(), project.languages, [image])
  assert.equal(pending.length, 0)
  const asset = video.default.asset
  assert.equal(asset.source, 'youtube')
  assert.equal(asset.youtubeId, 'abcd1234XYZ')
  assert.equal(asset.chapters[1].start, 1.75)
  await assert.rejects(editVideo(form(), project.languages, []), /poster/)
  await assert.rejects(
    inspectVideo(new File(['hello'], 'video.mp4', { type: 'video/mp4' })),
    /valid MP4/
  )
})
test('chapter validation and language-specific cuts, translations and fallback', async () => {
  for (const t of ['0', '-1', '2', 'Infinity', 'NaN']) {
    const f = form()
    f.delete('start')
    f.append('start', '0')
    f.append('start', t)
    assert.throws(() => readChapters(f, [], 2))
  }
  const wrong = form()
  wrong.set('start', '1')
  wrong.set('chapter', 'First')
  assert.throws(() => readChapters(wrong, []))
  const de = form('de')
  de.set('inheritAsset', 'on')
  de.set('translation', 'Anfang')
  de.set('title', '')
  const { video } = await editVideo(de, project.languages, [image], clip)
  assert.equal(resolveVideo(video, 'de', 'en').asset.chapters[0].label, 'Anfang')
  assert.equal(resolveVideo(video, 'de', 'en').title, '')
  assert.equal(resolveVideo(video, 'fr', 'en').asset.chapters[0].label, 'Start')
  const swapped = promoteVideo(video, 'en', 'de')
  assert.equal(swapped.default.asset.chapters[0].label, 'Anfang')
  assert.equal(resolveVideo(swapped, 'en', 'de').asset.chapters[0].label, 'Start')
  const separate = await editVideo(form('fr'), project.languages, [image], video)
  assert.equal(resolveVideo(separate.video, 'fr', 'en').asset.source, 'youtube')
  assert.equal(resolveVideo(separate.video, 'de', 'en').asset.source, 'file')
})
test('review compares fields, supports partial releases, respects posters and never applies unreviewed IDs', () => {
  assert.equal(review(draft, empty).length, 2)
  assert.equal(
    review({ ...draft, images: [{ ...image, updatedAt: '2026-02-01T00:00:00Z' }] }, draft).length,
    0
  )
  assert.throws(() => selection(draft, null, [clip.id], false), /first publication/)
  assert.throws(() => selection(draft, empty, [clip.id], false), /poster/)
  assert.throws(() => selection(draft, empty, [image.id], true), /poster/)
  assert.throws(() => selection(draft, empty, ['unknown'], true), /current/)
  assert.deepEqual(selection(draft, empty, [image.id], false), { ...draft, videos: [] })
  assert.deepEqual(selection(empty, draft, [clip.id, image.id], true), draft)
  assert.deepEqual(selection(draft, null, [image.id, clip.id], true), empty)
  const changed = {
    ...draft,
    project: { ...project, name: 'Renamed' },
    videos: [{ ...clip, name: 'Other' }]
  }
  const differences = review(changed, draft)
  assert.deepEqual(differences[0].fields, [{ path: 'name', before: 'Tour', after: 'Renamed' }])
  assert.equal(selection(changed, draft, [clip.id], false).project.name, 'Tour')
  assert.equal(selection(changed, draft, ['general'], true).videos[0].name, 'Other')
  assert.deepEqual(selection(changed, draft, ['general', clip.id], true), draft)
})
test('media responses expand posters, filter types and normalize byte ranges only on active files', async () => {
  const access: string[] = []
  const request = (path: string, query = '', range: string | null = null) =>
    mediaResponse(
      new URL('https://content.example/' + query),
      path,
      'default',
      draft,
      async (v, s) => {
        access.push(v.id + ':' + s)
        return new ReadableStream<Uint8Array>({
          start(controller) {
            controller.close()
          }
        })
      },
      true,
      range
    )
  const result = await (await request(clip.id, '?lang=de&expand=poster')).json()
  assert.equal(result.asset.poster.alt, 'Garten')
  assert.ok(result.asset.variants[0].url.endsWith(file.id))
  assert.equal((await (await request('', '?type=video')).json()).items[0].type, 'video')
  assert.equal((await (await request('', '?type=image')).json()).pagination.total, 1)
  const path = 'files/' + file.id
  const partial = await request(path, '', 'bytes=10-19')
  assert.equal(partial.status, 206)
  assert.equal(partial.headers.get('content-range'), 'bytes 10-19/500')
  assert.equal(partial.headers.get('content-length'), '10')
  await request(path, '', 'bytes=-10')
  await request(path, '', 'bytes=30-')
  for (const range of ['bytes=600-', 'bytes=30-1', 'bytes=-0', 'bytes=0-5,8-11', 'bytes=-'])
    assert.equal((await request(path, '', range)).status, 416)
  assert.equal((await request('files/' + randomUUID(), '', 'bytes=1-2')).status, 404)
  assert.deepEqual(
    access.map((a) => a.split(':')[1]),
    ['bytes=10-19', 'bytes=490-499', 'bytes=30-499']
  )
  assert.ok(contentSpec('production').components.schemas.VideoAsset)
})
