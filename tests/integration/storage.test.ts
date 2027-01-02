import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { PutObjectCommand } from '@aws-sdk/client-s3'
import { projectStore } from '@spatial-studio/storage/projects'
import { readPublished, releaseStore } from '@spatial-studio/storage/releases'
import { publishGeneral } from '@spatial-studio/publishing'
import { localEnv } from '../../scripts/local-env.ts'

test('two projects, separate S3 identities and concurrent updates', async (t) => {
  const config = {
    LOCAL_POSTGRES_ADMIN: randomUUID(),
    LOCAL_STUDIO_PASSWORD: randomUUID(),
    LOCAL_S3_WRITER: randomUUID(),
    LOCAL_S3_READER: randomUUID(),
    POSTGRES_PORT: '25432',
    S3_PORT: '28333'
  }
  const project = 'spatial-test-' + randomUUID()
  const compose = (...args: string[]) =>
    execFileSync('docker', ['compose', '-f', 'compose.yaml', '-p', project, ...args], {
      env: { ...process.env, ...config },
      stdio: 'inherit'
    })
  try {
    compose('up', '--wait', 'postgres', 's3')
    const studio = localEnv('studio', config)
    const delivery = localEnv('delivery', config)
    assert.equal('DATABASE_URL' in delivery, false)
    const pg = projectStore(studio.DATABASE_URL)
    const writer = releaseStore(studio)
    const reader = releaseStore(delivery)
    try {
      const first = { name: 'Example', languages: ['de', 'en'] }
      const second = { name: 'Another site', languages: ['fr'] }
      const other = await pg.create(second)
      assert.equal((await pg.list()).length, 2)
      assert.equal(await pg.save('default', 1, first), true)
      assert.equal(await pg.save('default', 1, second), false)
      assert.deepEqual((await pg.read(other))?.project, second)
      assert.deepEqual((await pg.read('default'))?.project, first)
      assert.equal(await readPublished(reader, other), null)

      await publishGeneral(writer, other, second, null)
      assert.equal(await readPublished(reader, 'default'), null)
      await publishGeneral(writer, 'default', first, null)
      const live = await readPublished(reader, 'default')
      assert.deepEqual(live?.project, first)
      assert.ok(live?.etag)
      assert.equal(await pg.save('default', 2, second), true)
      assert.deepEqual((await readPublished(reader, 'default'))?.project, first)
      await publishGeneral(writer, 'default', second, live.etag)
      await assert.rejects(publishGeneral(writer, 'default', first, live.etag), {
        name: 'PreconditionFailed'
      })
      await assert.rejects(publishGeneral(writer, other, first, null), {
        name: 'PreconditionFailed'
      })
      assert.deepEqual((await readPublished(reader, 'default'))?.project, second)
      assert.deepEqual((await readPublished(reader, other))?.project, second)
      await assert.rejects(publishGeneral(reader, other, first, null), { name: 'AccessDenied' })

      await writer.client.send(
        new PutObjectCommand({
          Bucket: writer.bucket,
          Key: 'projects/default/current.json',
          Body: JSON.stringify({ release: '../other' })
        })
      )
      await assert.rejects(readPublished(reader, 'default'), /Invalid release manifest/)
      t.diagnostic('Draft revisions, conditional S3 writes and read-only Delivery verified.')
    } finally {
      await pg.close()
      reader.client.destroy()
      writer.client.destroy()
    }
  } finally {
    compose('down', '--volumes')
  }
})
