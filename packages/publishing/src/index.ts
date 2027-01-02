import { randomUUID } from 'node:crypto'
import { PutObjectCommand } from '@aws-sdk/client-s3'
import { parseGeneral, type General } from '@spatial-studio/core'
import { releasePrefix, type ReleaseStore } from '@spatial-studio/storage/releases'

export async function publishGeneral(
  store: ReleaseStore,
  projectId: string,
  draft: General,
  previousETag: string | null
) {
  const release = randomUUID()
  const prefix = releasePrefix(projectId)
  const shared = { Bucket: store.bucket, ContentType: 'application/json' }
  await store.client.send(
    new PutObjectCommand({
      ...shared,
      Key: prefix + `releases/${release}/general.json`,
      Body: JSON.stringify(parseGeneral(draft)),
      IfNoneMatch: '*'
    })
  )
  // A concurrent publication must not overwrite the release approved by another editor.
  await store.client.send(
    new PutObjectCommand({
      ...shared,
      Key: prefix + 'current.json',
      Body: JSON.stringify({ release }),
      CacheControl: 'no-store',
      ...(previousETag ? { IfMatch: previousETag } : { IfNoneMatch: '*' })
    })
  )
  return release
}
