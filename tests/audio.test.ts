import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { editAudio, inspectAudio } from '../apps/studio/src/lib/server/audio.ts'
import { audioFiles, matchesTrack, promoteTrack, resolveTrack } from '@spatial-studio/core/tracks'
import { review, selection } from '@spatial-studio/core/review'
import { copyMedia } from '@spatial-studio/publishing'
import { mediaResponse } from '@spatial-studio/content-api/images'
import { contentSpec } from '@spatial-studio/content-api/openapi'

const project = { name: 'Audio tour', languages: ['en', 'de', 'fr'] }
const empty = { project, images: [], videos: [], audio: [] }
// Mono PCM silence with a real WAV header. The filename and upload MIME are intentionally wrong.
function wave(seconds = 1, rate = 8000) {
  const size = rate * seconds * 2
  const bytes = Buffer.alloc(44 + size)
  bytes.write('RIFF', 0)
  bytes.writeUInt32LE(size + 36, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(rate, 24)
  bytes.writeUInt32LE(rate * 2, 28)
  bytes.writeUInt16LE(2, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(size, 40)
  return new File([bytes], 'recording.mp3', { type: 'audio/mpeg' })
}
const form = (language = 'en') => {
  const f = new FormData()
  f.set('name', 'Guide')
  f.set('lang', language)
  f.set('tags', 'Visit, Guide')
  f.set('title', 'Entrance')
  f.set('start', '0')
  f.set('chapter', 'Start')
  f.set('files', wave())
  return f
}
const create = async () => (await editAudio(form(), project.languages)).audio

test('audio detects actual bytes, rejects malformed uploads, duplicate variants and mismatched timelines', async () => {
  const v = await inspectAudio(wave())
  assert.equal(v.mimeType, 'audio/wav')
  assert.equal(v.duration, 1)
  assert.equal(v.channels, 1)
  assert.equal(v.sampleRate, 8000)
  assert.ok(v.bitrate > 0)
  await assert.rejects(
    inspectAudio(new File(['RIFF'], 'fake.wav', { type: 'audio/wav' })),
    /readable audio/
  )
  const input = form()
  input.delete('files')
  await assert.rejects(editAudio(input, project.languages), /Add a media file/)
  input.append('files', wave())
  input.append('files', wave())
  await assert.rejects(editAudio(input, project.languages), /existing version/)
  input.set('files', wave())
  input.append('files', wave(2, 16000))
  await assert.rejects(editAudio(input, project.languages), /same cut/)
  input.set('files', wave())
  input.set('start', '1')
  await assert.rejects(editAudio(input, project.languages), /chapter/)
})

test('localized audio can inherit files, translate chapters, replace files and change the default language', async () => {
  const original = await create()
  const de = new FormData()
  de.set('name', 'Guide')
  de.set('lang', 'de')
  de.set('inheritAsset', 'on')
  de.set('translation', 'Auftakt')
  de.set('title', 'Eingang')
  const { audio, pending } = await editAudio(de, project.languages, original)
  assert.equal(pending.length, 0)
  const localized = resolveTrack(audio, 'de', 'en')
  assert.equal(localized.assetLanguage, 'en')
  assert.equal(localized.asset.chapters[0].label, 'Auftakt')
  assert.equal(localized.title, 'Eingang')
  assert.ok(matchesTrack(audio, 'auftakt'))
  const promoted = promoteTrack(audio, 'en', 'de')
  assert.equal(promoted.default.asset.chapters[0].label, 'Auftakt')
  assert.equal(resolveTrack(promoted, 'en', 'de').title, 'Entrance')
  const fr = form('fr')
  fr.set('files', wave(2))
  fr.set('title', 'Entrée')
  const edited = await editAudio(fr, project.languages, audio)
  assert.equal(edited.pending.length, 1)
  assert.equal(resolveTrack(edited.audio, 'fr', 'en').asset.duration, 2)
  assert.equal(audioFiles(edited.audio).length, 2)
  const swapped = promoteTrack(edited.audio, 'en', 'fr')
  assert.equal(resolveTrack(swapped, 'en', 'fr').asset.duration, 1)
  assert.equal(swapped.default.asset.duration, 2)
  const replacement = form()
  replacement.set('removeVariant', original.default.asset.variants[0].id)
  const replaced = await editAudio(replacement, project.languages, original)
  assert.notEqual(
    replaced.audio.default.asset.variants[0].id,
    original.default.asset.variants[0].id
  )
})

test('audio can be published or restored independently of other drafts', async () => {
  const audio = await create()
  const live = { ...empty, audio: [audio] }
  assert.equal(review(live, empty)[0].group, 'Audio')
  const draft = {
    ...live,
    project: { ...project, name: 'Renamed' },
    audio: [{ ...audio, name: 'New guide' }]
  }
  const next = selection(draft, live, [audio.id], false)
  assert.equal(next.project.name, project.name)
  assert.equal(next.audio[0].name, 'New guide')
  await copyMedia('default', next, live, {})
  assert.deepEqual(selection(empty, live, [audio.id], true), live)
  assert.deepEqual(selection(live, null, [audio.id], true), empty)
  assert.deepEqual(selection(empty, live, [audio.id], false), empty)
})

test('audio API lists metadata, resolves language fallback and restricts byte ranges to active files', async () => {
  const audio = await create()
  const file = audio.default.asset.variants[0]
  const url = new URL(
    'https://example.org/api/v1/content/media?type=audio&lang=de&tag=visit&search=guide'
  )
  const request = (path: string, range?: string) =>
    mediaResponse(
      url,
      path,
      'default',
      { ...empty, audio: [audio] },
      async (v, r) => {
        assert.equal(v.id, file.id)
        assert.equal(r, 'bytes=0-4')
        return wave().slice(0, 5).stream()
      },
      true,
      range
    )
  const result = await (await request('')).json()
  assert.equal(result.pagination.total, 1)
  assert.equal(result.items[0].assetLanguage, 'en')
  const { asset } = await (await request(audio.id)).json()
  assert.ok(asset.variants[0].url.endsWith('/files/' + file.id))
  const partial = await request('files/' + file.id, 'bytes=0-4')
  assert.equal(partial.status, 206)
  assert.equal(partial.headers.get('content-type'), 'audio/wav')
  assert.equal((await partial.arrayBuffer()).byteLength, 5)
  assert.equal((await request('files/' + randomUUID())).status, 404)
  assert.equal((await request('files/' + file.id, 'bytes=999999-')).status, 416)
  assert.ok(contentSpec('production').components.schemas.AudioAsset)
  assert.ok(contentSpec('authoring').components.schemas.LocalizedAudio)
})
