import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import postgres from 'postgres'
import { projectStore } from '@spatial-studio/storage/projects'
import { readPublished, releaseStore } from '@spatial-studio/storage/releases'
import { publishGeneral, PublicationConflict } from '@spatial-studio/publishing'

test('draft isolation, transactional activation and read permissions on disposable Neon branches', async () => {
  const { TEST_STUDIO_URL, TEST_PUBLISH_URL, TEST_DELIVERY_URL } = process.env
  assert.ok(
    TEST_STUDIO_URL && TEST_PUBLISH_URL && TEST_DELIVERY_URL,
    'Provide three test connections to disposable branches.'
  )
  const pg = projectStore(TEST_STUDIO_URL)
  const studio = postgres(TEST_STUDIO_URL, { prepare: false })
  const actor = randomUUID()
  const writer = releaseStore(TEST_PUBLISH_URL)
  const reader = releaseStore(TEST_DELIVERY_URL)
  try {
    const first = { name: 'Example', languages: ['de', 'en'] }
    const second = { name: 'Another site', languages: ['fr'] }
    assert.equal(await readPublished(reader, 'default'), null)
    await studio`INSERT INTO studio_users (id,name,email,"emailVerified",active)
      VALUES (${actor},'Test editor',${actor + '@example.invalid'},false,false)`
    const other = await pg.create(second, actor)
    assert.equal(await pg.save(other, 1, first, actor), true)
    assert.equal(await pg.save(other, 1, second, actor), false)
    assert.deepEqual(await pg.latestChange(other), {
      name: 'Test editor',
      kind: 'saved',
      revision: 2
    })
    assert.deepEqual((await pg.read(other))?.project, first)
    await publishGeneral(writer, other, second, null)
    assert.deepEqual((await readPublished(writer, other))?.project, second)
    assert.equal(await readPublished(reader, other), null)

    const current = await publishGeneral(writer, 'default', first, null)
    assert.deepEqual((await readPublished(reader, 'default'))?.project, first)
    await publishGeneral(writer, 'default', second, current)
    await assert.rejects(publishGeneral(writer, 'default', first, current), PublicationConflict)
    await assert.rejects(publishGeneral(writer, other, first, null), PublicationConflict)
    assert.deepEqual((await readPublished(reader, 'default'))?.project, second)
    await assert.rejects(reader`SELECT * FROM delivery.releases`, { code: '42501' })
    await assert.rejects(reader`UPDATE delivery.live SET release_id = release_id WHERE false`, {
      code: '42501'
    })
    await assert.rejects(writer`DELETE FROM delivery.releases WHERE false`, { code: '42501' })
    const [row] = await reader`SELECT to_regclass('public.studio_projects') AS drafts`
    assert.equal(row.drafts, null)
  } finally {
    await Promise.all([pg.close(), writer.end(), reader.end(), studio.end()])
  }
})
