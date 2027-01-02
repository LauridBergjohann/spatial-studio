import { basename } from 'node:path'
import { createServer } from 'vite'
import { localEnv } from './local-env.ts'

const app = basename(process.cwd())
if (app !== 'studio' && app !== 'delivery') throw new Error('Run from an app workspace.')
if (!process.env.S3_BUCKET) {
  const local = localEnv(app)
  if (app === 'delivery' && process.env.SPATIAL_PROJECT_ID) {
    local.SPATIAL_PROJECT_ID = process.env.SPATIAL_PROJECT_ID
  }
  Object.assign(process.env, local)
}
const server = await createServer()
await server.listen()
server.printUrls()
