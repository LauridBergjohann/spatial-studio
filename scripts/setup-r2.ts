import { readFileSync, writeFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { verifyStorage } from './verify-storage.ts'
import { configureR2 } from './r2-config.ts'

function prepare(app: 'studio' | 'delivery') {
  const file = `apps/${app}/.env.local`
  const before = readFileSync(file, 'utf8')
  const after = configureR2(app, before, process.env)
  return { file, before, after, env: parseEnv(after) }
}

async function setup() {
  const studio = prepare('studio')
  const delivery = prepare('delivery')
  if (studio.env.PUBLISH_S3_ACCESS_KEY_ID === delivery.env.MEDIA_S3_ACCESS_KEY_ID) {
    throw new Error('Provide separate publisher and reader credentials.')
  }
  try {
    await verifyStorage(studio.env, delivery.env)
  } catch (error) {
    const failure = error as {
      name?: string
      message?: string
      $metadata?: { httpStatusCode?: number }
    }
    const status = failure.$metadata?.httpStatusCode
    const reason =
      failure.message?.match(/^Unexpected anonymous status \d{3}$/)?.[0] ??
      (status ? `HTTP ${status}` : failure.name)
    throw new Error(
      `Storage verification failed (${reason}). Check bucket settings and permissions.`
    )
  }
  for (const app of [studio, delivery]) {
    if (readFileSync(app.file, 'utf8') !== app.before)
      throw new Error('Configuration changed during setup.')
  }
  try {
    for (const app of [studio, delivery]) writeFileSync(app.file, app.after, { mode: 0o600 })
  } catch (error) {
    for (const app of [studio, delivery]) writeFileSync(app.file, app.before, { mode: 0o600 })
    throw error
  }
  console.log(
    'Verified R2 access and updated the two private app configurations. Restart both apps.'
  )
}

setup().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
