import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isProjectId, parseGeneral } from '@spatial-studio/core'
import { generalEndpoint } from '@spatial-studio/content-api/read'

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

test('project IDs cannot come from arbitrary names or paths', () => {
  assert.ok(isProjectId('default'))
  for (const id of ['', 'site', '../default', 'default/releases', 'default%2F', 'default ']) {
    assert.equal(isProjectId(id), false)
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
