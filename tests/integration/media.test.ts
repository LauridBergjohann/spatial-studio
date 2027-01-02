import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseEnv } from 'node:util'
import { mediaKey, mediaStore } from '@spatial-studio/storage/media'

const config = (app: string) => parseEnv(readFileSync(`apps/${app}/.env.local`, 'utf8'))
type Store = ReturnType<typeof mediaStore>

test('private originals, publication and read-only Delivery', async () => {
  const studio = config('studio')
  const original = mediaStore(studio)
  const publish = mediaStore(studio, 'PUBLISH_S3')
  const delivery = mediaStore(config('delivery'))

  const assetId = randomUUID()
  const key = mediaKey('default', assetId)
  const body = Buffer.from('Spatial Studio S3 test ' + randomUUID())
  const object = (store: Store) => store.object('default', assetId)
  const put = (store: Store) => object(store).put(body, 'application/octet-stream')
  const read = async (store: Store, range?: string) => {
    const response = await object(store).get(range)
    return Buffer.from(await response.Body!.transformToByteArray())
  }
  const anonymous = async (store: Store) => {
    const result = await fetch(`${store.endpoint}/${store.bucket}/${key}`, { redirect: 'manual' })
    await result.body?.cancel()
    assert.ok([401, 403, 404].includes(result.status), 'Unexpected anonymous access')
  }
  const denied = (error: unknown) =>
    (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 403

  try {
    assert.equal(publish.endpoint, delivery.endpoint)
    assert.equal(publish.bucket, delivery.bucket)
    assert.ok(original.endpoint !== publish.endpoint || original.bucket !== publish.bucket)
    await put(original)
    assert.deepEqual(await read(original), body)
    await anonymous(original)
    await put(publish)
    assert.deepEqual(await read(delivery), body)
    assert.deepEqual(await read(delivery, 'bytes=1-7'), body.subarray(1, 8))
    await anonymous(delivery)
    await assert.rejects(put(delivery), denied)
    await assert.rejects(read(publish), denied)
    await assert.rejects(object(delivery).remove(), denied)
  } finally {
    try {
      await Promise.all([original, publish].map((store) => object(store).remove()))
      for (const store of [original, delivery]) {
        await assert.rejects(
          read(store),
          (error: unknown) =>
            (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404
        )
      }
    } finally {
      for (const store of [original, publish, delivery]) store.close()
    }
  }
})
