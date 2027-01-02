import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseGeneral } from '@spatial-studio/core'
import { generalEndpoint } from '@spatial-studio/content-api/read'
import { releasePrefix } from '@spatial-studio/storage/releases'

test('project settings validate languages and select only public fields', () => {
  const example = { name: 'Example', languages: ['en', 'de'] }
  assert.deepEqual(
    parseGeneral({ name: ' Example ', languages: ['EN', 'de'], note: 'Private' }),
    example
  )
  for (const languages of [[], ['de', 'DE'], ['invalid tag'], [42]]) {
    assert.throws(() => parseGeneral({ ...example, languages }))
  }
  assert.throws(() => parseGeneral({ ...example, name: ' ' }))
})

test('S3 object prefixes cannot come from arbitrary names or paths', () => {
  assert.equal(releasePrefix('default'), 'projects/default/')
  for (const id of ['', 'site', '../default', 'default/releases', 'default%2F', 'default ']) {
    assert.throws(() => releasePrefix(id))
  }
})

test('unpublished data returns 404, storage errors are not mistaken for missing releases', async () => {
  const delivery = generalEndpoint(async () => null)
  assert.equal((await delivery()).status, 404)
  const unavailable = generalEndpoint(async () => {
    throw new Error('Storage unavailable')
  })
  await assert.rejects(unavailable(), /Storage unavailable/)
})
