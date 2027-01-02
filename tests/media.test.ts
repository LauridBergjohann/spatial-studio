import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { mediaKey, mediaStore } from '@spatial-studio/storage/media'

test('media paths use project and asset IDs only', () => {
  const id = randomUUID()
  assert.equal(mediaKey('default', id), `projects/default/media/${id}`)
  assert.notEqual(mediaKey('default', id), mediaKey(randomUUID(), id))
  assert.throws(() => mediaKey('../other', id))
  assert.throws(() => mediaKey('default', '../photo.jpg'))
})

test('storage requires explicit credentials for the selected connection and an HTTPS origin', () => {
  assert.throws(
    () => mediaStore({ MEDIA_S3_ENDPOINT: 'https://storage.example' }, 'PUBLISH_S3'),
    /PUBLISH_S3_ENDPOINT/
  )
  for (const endpoint of [
    'http://storage.example',
    'https://storage.example/bucket',
    'https://user@storage.example'
  ]) {
    assert.throws(() => mediaStore({ MEDIA_S3_ENDPOINT: endpoint }), /HTTPS/)
  }
  assert.throws(
    () =>
      mediaStore({
        MEDIA_S3_ENDPOINT: 'https://storage.example',
        MEDIA_S3_BUCKET: 'test',
        MEDIA_S3_REGION: 'test'
      }),
    /MEDIA_S3_ACCESS_KEY_ID/
  )
})
