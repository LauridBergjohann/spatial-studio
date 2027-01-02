import { S3Client, GetObjectCommand, NoSuchKey } from '@aws-sdk/client-s3'
import { isProjectId, isUuid, parseGeneral } from '@spatial-studio/core'

export function releaseStore(env: NodeJS.ProcessEnv) {
  const bucket = env.S3_BUCKET
  if (!bucket || !env.AWS_REGION) throw new Error('Set S3_BUCKET and AWS_REGION.')
  const endpoint = env.S3_ENDPOINT || undefined
  const accessKeyId = env.AWS_ACCESS_KEY_ID
  const secretAccessKey = env.AWS_SECRET_ACCESS_KEY
  if (!!accessKeyId !== !!secretAccessKey) throw new Error('Incomplete S3 credentials.')
  const credentials =
    accessKeyId && secretAccessKey
      ? { accessKeyId, secretAccessKey, sessionToken: env.AWS_SESSION_TOKEN }
      : undefined
  const client = new S3Client({
    region: env.AWS_REGION,
    endpoint,
    forcePathStyle: !!endpoint,
    credentials
  })
  return { client, bucket }
}

export type ReleaseStore = ReturnType<typeof releaseStore>

export function releasePrefix(projectId: string) {
  if (!isProjectId(projectId)) throw new Error('Invalid project ID.')
  return `projects/${projectId}/`
}

async function object(store: ReleaseStore, key: string) {
  const response = await store.client.send(new GetObjectCommand({ Bucket: store.bucket, Key: key }))
  if (!response.Body || !response.ETag) throw new Error('Incomplete release object.')
  const data: unknown = JSON.parse(await response.Body.transformToString())
  return { data, etag: response.ETag }
}

export async function readPublished(store: ReleaseStore, projectId: string) {
  const prefix = releasePrefix(projectId)
  let current
  try {
    current = await object(store, prefix + 'current.json')
  } catch (error) {
    if (error instanceof NoSuchKey) return null
    throw error
  }
  const pointer = current.data
  if (
    !pointer ||
    typeof pointer !== 'object' ||
    !('release' in pointer) ||
    !isUuid(pointer.release)
  ) {
    throw new Error('Invalid release manifest.')
  }
  const { data } = await object(store, prefix + `releases/${pointer.release}/general.json`)
  return { project: parseGeneral(data), etag: current.etag }
}
