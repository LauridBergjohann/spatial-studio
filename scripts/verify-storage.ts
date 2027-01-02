import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mediaKey, mediaStore } from '@spatial-studio/storage/media'

type Store = ReturnType<typeof mediaStore>

export async function verifyStorage(studio: NodeJS.ProcessEnv, reader: NodeJS.ProcessEnv) {
  const original = mediaStore(studio)
  const publish = mediaStore(studio, 'PUBLISH_S3')
  const delivery = mediaStore(reader)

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
    // R2's S3 endpoint reports a missing Authorization header as InvalidArgument.
    // Only this particular response counts as an authentication failure.
    if (store.isR2 && result.status === 400) {
      const error = await result.text()
      assert.ok(
        error.includes('<Code>InvalidArgument</Code>') &&
          error.includes('<Message>Authorization</Message>'),
        'Unexpected anonymous status 400'
      )
      return
    }
    await result.body?.cancel()
    assert.ok(
      [401, 403, 404].includes(result.status),
      `Unexpected anonymous status ${result.status}`
    )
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
    // Cloudflare only offers read/write for an object writer. Neon supports write-only.
    if (publish.isR2) assert.deepEqual(await read(publish), body)
    else await assert.rejects(read(publish), denied)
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
}
