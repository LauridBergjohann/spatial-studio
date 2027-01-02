import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import postgres from 'postgres'

// One-time initialization of two fresh Neon projects. Never persist owner connections.
function admin(name: string) {
  const url = new URL(process.env[name] ?? '')
  if (!url.hostname.endsWith('.neon.tech') || url.hostname.split('.')[0].endsWith('-pooler')) {
    throw new Error('Use direct Neon connections.')
  }
  url.searchParams.set('sslmode', 'verify-full')
  url.searchParams.set('channel_binding', 'require')
  return url
}

function runtimeUrl(owner: URL, role: string, password: string) {
  const url = new URL(owner)
  url.hostname = url.hostname.replace('.', '-pooler.')
  url.username = role
  url.password = password
  return url.href
}

async function provision() {
  const studio = admin('STUDIO_ADMIN_URL')
  const delivery = admin('DELIVERY_ADMIN_URL')
  if (studio.hostname === delivery.hostname) throw new Error('Use separate Neon projects.')
  const editorFile = 'apps/studio/.env.local'
  const readerFile = 'apps/delivery/.env.local'
  if (existsSync(editorFile) || existsSync(readerFile))
    throw new Error('App configuration already exists.')
  const options = { max: 1, prepare: false, connect_timeout: 15 }
  const drafts = postgres(studio.href, options)
  const live = postgres(delivery.href, options)
  const editor = randomBytes(32).toString('hex')
  const publisher = randomBytes(32).toString('hex')
  const reader = randomBytes(32).toString('hex')
  try {
    for (const sql of [drafts, live]) {
      const [row] = await sql`SELECT EXISTS (SELECT FROM pg_roles
        WHERE rolname IN ('spatial_editor','spatial_publisher','spatial_reader'))
        OR to_regclass('public.studio_projects') IS NOT NULL
        OR to_regnamespace('delivery') IS NOT NULL AS occupied`
      if (row.occupied) throw new Error('Use fresh projects.')
    }
    await drafts.unsafe(readFileSync('database/001-projects.sql', 'utf8')).simple()
    // Password literals are generated hex only. No user input is interpolated.
    await drafts.begin(async (tx) => {
      await tx.unsafe(`CREATE ROLE spatial_editor LOGIN PASSWORD '${editor}'`)
      await tx`GRANT SELECT, INSERT (name, languages), UPDATE (name, languages, revision)
        ON public.studio_projects TO spatial_editor`
    })
    await drafts.unsafe(readFileSync('database/002-studio-auth.sql', 'utf8')).simple()
    await drafts.unsafe(readFileSync('database/003-studio-images.sql', 'utf8')).simple()
    await drafts.unsafe(readFileSync('database/004-studio-videos.sql', 'utf8')).simple()
    await drafts.unsafe(readFileSync('database/005-studio-audio.sql', 'utf8')).simple()
    await live.begin(async (tx) => {
      await tx.unsafe(`CREATE ROLE spatial_publisher LOGIN PASSWORD '${publisher}'`)
      await tx.unsafe(`CREATE ROLE spatial_reader LOGIN PASSWORD '${reader}'`)
      await tx.unsafe(readFileSync('database/001-delivery.sql', 'utf8')).simple()
    })
    await live.unsafe(readFileSync('database/002-delivery-images.sql', 'utf8')).simple()
    await live.unsafe(readFileSync('database/003-delivery-videos.sql', 'utf8')).simple()
    await live.unsafe(readFileSync('database/004-delivery-audio.sql', 'utf8')).simple()
    const write = (file: string, lines: string[]) =>
      writeFileSync(file, lines.join('\n') + '\n', { mode: 0o600, flag: 'wx' })
    write(editorFile, [
      'DATABASE_URL=' + runtimeUrl(studio, 'spatial_editor', editor),
      'PUBLISH_DATABASE_URL=' + runtimeUrl(delivery, 'spatial_publisher', publisher),
      'BETTER_AUTH_SECRET=' + randomBytes(32).toString('base64url'),
      'STUDIO_SETUP_TOKEN=' + randomBytes(32).toString('base64url')
    ])
    write(readerFile, [
      'DATABASE_URL=' + runtimeUrl(delivery, 'spatial_reader', reader),
      'SPATIAL_PROJECT_ID=default'
    ])
    console.log('Created the Studio and Delivery schemas, roles and private app configurations.')
  } finally {
    await Promise.all([drafts.end(), live.end()])
  }
}

provision().catch((error) => {
  // Driver diagnostics may contain credentials, including role creation statements.
  console.error(
    'Neon setup failed. Check the two direct admin URLs and empty projects.',
    error.code ?? error.name
  )
  process.exitCode = 1
})
