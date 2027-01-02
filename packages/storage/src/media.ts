import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3'
import { isProjectId, isUuid } from '@spatial-studio/core'

export function mediaKey(projectId: string, assetId: string) {
  if (!isProjectId(projectId) || !isUuid(assetId)) throw new Error('Invalid project or asset ID.')
  return `projects/${projectId}/media/${assetId}`
}

// Use an explicit identity for each connection. Never fall back to machine-wide AWS credentials.
export function mediaStore(env: NodeJS.ProcessEnv, prefix: 'MEDIA_S3' | 'PUBLISH_S3' = 'MEDIA_S3') {
  function required(field: string) {
    const name = `${prefix}_${field}`
    const value = env[name]
    if (!value) throw new Error(`Missing ${name}.`)
    return value
  }

  const endpoint = new URL(required('ENDPOINT'))
  if (
    endpoint.protocol !== 'https:' ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    endpoint.pathname !== '/'
  ) {
    throw new Error('Expected an HTTPS storage endpoint without credentials or a path.')
  }
  const bucket = required('BUCKET')
  const isR2 = endpoint.hostname.endsWith('.r2.cloudflarestorage.com')
  const region = required('REGION')
  if (isR2 && region !== 'auto') throw new Error('Use region auto for Cloudflare R2.')
  const client = new S3Client({
    endpoint: endpoint.origin,
    forcePathStyle: true,
    region,
    // R2 only supports composite CRC32 checksums, unlike the SDK's default single PUT.
    ...(isR2 && { requestChecksumCalculation: 'WHEN_REQUIRED' }),
    credentials: {
      accessKeyId: required('ACCESS_KEY_ID'),
      secretAccessKey: required('SECRET_ACCESS_KEY')
    }
  })
  return {
    bucket,
    isR2,
    endpoint: endpoint.origin,
    object(projectId: string, assetId: string) {
      const location = { Bucket: bucket, Key: mediaKey(projectId, assetId) }
      return {
        put(body: Uint8Array, contentType: string) {
          return client.send(
            new PutObjectCommand({ ...location, Body: body, ContentType: contentType })
          )
        },
        get(range?: string) {
          return client.send(new GetObjectCommand({ ...location, Range: range }))
        },
        remove() {
          return client.send(new DeleteObjectCommand(location))
        }
      }
    },
    close: () => client.destroy()
  }
}
