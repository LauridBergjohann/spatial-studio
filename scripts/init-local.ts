import { randomBytes } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'

if (!existsSync('.env')) {
  const keys = [
    'LOCAL_POSTGRES_ADMIN',
    'LOCAL_STUDIO_PASSWORD',
    'LOCAL_S3_WRITER',
    'LOCAL_S3_READER'
  ]
  const content = keys.map((key) => key + '=' + randomBytes(32).toString('hex')).join('\n')
  writeFileSync('.env', content + '\n', { flag: 'wx', mode: 0o600 })
  console.log('Generated private credentials for local Compose services in .env.')
}
