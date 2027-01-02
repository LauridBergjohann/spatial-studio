import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

// Read the development file without putting unrelated credentials in the app environment.
export function localEnv(
  app: 'studio' | 'delivery',
  config = parseEnv(readFileSync(new URL('../.env', import.meta.url), 'utf8'))
): NodeJS.ProcessEnv {
  const writer = app === 'studio'
  const secret = writer ? config.LOCAL_S3_WRITER : config.LOCAL_S3_READER
  if (!secret || (writer && !config.LOCAL_STUDIO_PASSWORD))
    throw new Error('Missing local credentials. Run npm run setup.')
  return {
    ...(writer
      ? {
          DATABASE_URL: `postgresql://studio:${config.LOCAL_STUDIO_PASSWORD}@127.0.0.1:${config.POSTGRES_PORT || '15432'}/spatial`
        }
      : { SPATIAL_PROJECT_ID: config.SPATIAL_PROJECT_ID || 'default' }),
    S3_BUCKET: 'spatial-published',
    S3_ENDPOINT: `http://127.0.0.1:${config.S3_PORT || '18333'}`,
    AWS_REGION: 'us-east-1',
    AWS_ACCESS_KEY_ID: writer ? 'local-studio' : 'local-delivery',
    AWS_SECRET_ACCESS_KEY: secret
  }
}
