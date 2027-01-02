import { existsSync } from 'node:fs'
import { createServer } from 'vite'

// Each dev server starts in its own workspace and reads only its own credentials.
if (existsSync('.env.local')) process.loadEnvFile('.env.local')
const server = await createServer()
await server.listen()
server.printUrls()
