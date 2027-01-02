import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { parseGeneral } from '@spatial-studio/core'
import { generalEndpoint } from '@spatial-studio/content-api/read'
import { publishGeneral } from '@spatial-studio/publishing'
import { readDraft, readPublished } from '@spatial-studio/storage/read'
import { saveDraft } from '@spatial-studio/storage/write'

async function workspace(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'spatial-studio-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return { drafts: join(root, 'drafts'), releases: join(root, 'published') }
}

const example = { name: 'Example', languages: ['en', 'de'] }

test('project settings validate languages and select only public fields', () => {
  assert.deepEqual(
    parseGeneral({ name: ' Example ', languages: ['EN', 'de'], note: 'Private' }),
    example
  )
  for (const languages of [[], ['de', 'DE'], ['invalid tag'], [42]]) {
    assert.throws(() => parseGeneral({ ...example, languages }))
  }
  assert.throws(() => parseGeneral({ ...example, name: ' ' }))
})

test('the same endpoint isolates the draft from the active release', async (t) => {
  const { drafts, releases } = await workspace(t)
  const studio = generalEndpoint(() => readDraft(drafts))
  const delivery = generalEndpoint(() => readPublished(releases))

  await saveDraft(drafts, example)
  assert.deepEqual(await (await studio()).json(), example)
  assert.equal((await delivery()).status, 404)
  const first = await publishGeneral(releases, await readDraft(drafts))
  const next = { ...example, name: 'Next' }
  await saveDraft(drafts, next)
  assert.deepEqual(await (await studio()).json(), next)
  assert.deepEqual(await (await delivery()).json(), example)

  await publishGeneral(releases, await readDraft(drafts))
  assert.deepEqual(await (await delivery()).json(), next)
  const previous = await readFile(join(releases, 'releases', first, 'general.json'), 'utf8')
  assert.deepEqual(JSON.parse(previous), example)
})

test('invalid data cannot replace an active release or trigger a draft fallback', async (t) => {
  const { releases } = await workspace(t)
  await publishGeneral(releases, example)
  await assert.rejects(publishGeneral(releases, { ...example, languages: [] }))
  assert.deepEqual(await readPublished(releases), example)
  await writeFile(join(releases, 'current.json'), JSON.stringify({ release: '../drafts' }))
  await assert.rejects(readPublished(releases), /Invalid release manifest/)
})
