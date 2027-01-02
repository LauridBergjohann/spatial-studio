import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { getRequestEvent } from '$app/server'
import { betterAuth } from 'better-auth'
import { sveltekitCookies } from 'better-auth/svelte-kit'
import { Kysely, PostgresDialect, sql } from 'kysely'
import { Pool } from 'pg'

let database: Kysely<unknown> | undefined
export function db() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('Missing Studio database configuration.')
  return (database ??= new Kysely<unknown>({
    dialect: new PostgresDialect({
      pool: new Pool({
        connectionString,
        max: 5,
        connectionTimeoutMillis: 10000,
        idleTimeoutMillis: 10000
      })
    })
  }))
}

// No public Better Auth handler. Only the server-side enrollment transaction
// gets a client capable of creating accounts.
function client(database: Kysely<unknown>, origin: string, enroll = false) {
  const secret = process.env.BETTER_AUTH_SECRET
  if (!secret || secret.length < 32) throw new Error('Configure BETTER_AUTH_SECRET.')
  return betterAuth({
    baseURL: origin,
    secret,
    database: { db: database, type: 'postgres', transaction: !enroll },
    emailAndPassword: {
      enabled: true,
      disableSignUp: !enroll,
      minPasswordLength: 15,
      maxPasswordLength: 128
    },
    user: {
      modelName: 'studio_users',
      additionalFields: {
        active: { type: 'boolean', required: true, defaultValue: true, input: false }
      }
    },
    account: { modelName: 'studio_accounts' },
    session: {
      modelName: 'studio_sessions',
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: false }
    },
    verification: { modelName: 'studio_verifications' },
    advanced: {
      // The main client checks the schema in the request hook. A Kysely
      // transaction cannot acquire another connection for introspection.
      database: { validateSchema: !enroll },
      cookiePrefix: 'spatial-studio',
      useSecureCookies: origin.startsWith('https:'),
      ipAddress: { disableIpTracking: true }
    },
    plugins: [sveltekitCookies(getRequestEvent)],
    logger: { disabled: true }
  })
}
let instance: ReturnType<typeof client> | undefined
export function auth() {
  const origin = getRequestEvent().url.origin
  if (!instance || instance.options.baseURL !== origin) instance = client(db(), origin)
  return instance.api
}

const digest = (value: string) => createHash('sha256').update(value).digest()
export const field = (form: FormData, key: string) => String(form.get(key) ?? '')
export const emailField = (form: FormData) => field(form, 'email').trim().toLowerCase()
export const validEmail = (email: string) =>
  email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
export const validPassword = (password: string) => password.length >= 15 && password.length <= 128

// These are server API calls, so Better Auth's HTTP rate limiter does not run.
// Count attempts across app instances without storing addresses or trusting forwarded IPs.
export async function allowed(scope: string, identity: string) {
  const database = db()
  await sql`DELETE FROM studio_attempts WHERE expires_at <= now()`.execute(database)
  for (const [key, limit] of [
    [scope, 100],
    [scope + ':' + digest(identity).toString('hex'), 10]
  ] as const) {
    const { rows } = await sql<{ attempts: number }>`
      INSERT INTO studio_attempts (key,attempts,expires_at) VALUES (${key},1,now()+interval '10 minutes')
      ON CONFLICT (key) DO UPDATE SET attempts=studio_attempts.attempts+1
      RETURNING attempts`.execute(database)
    if (rows[0].attempts > limit) return false
  }
  return true
}

export async function firstRun(database = db()) {
  const { rows } = await sql`SELECT 1 FROM studio_users LIMIT 1`.execute(database)
  return rows.length === 0
}

export async function register(form: FormData, setup: boolean) {
  const token = field(form, 'token').trim()
  const name = field(form, 'name').trim()
  const password = field(form, 'password')
  if (!name || name.length > 100 || !validPassword(password) || password !== field(form, 'confirm'))
    return false
  const expected = process.env.STUDIO_SETUP_TOKEN
  if (
    setup &&
    (!expected || expected.length < 32 || !timingSafeEqual(digest(token), digest(expected)))
  )
    return false
  const { request, url } = getRequestEvent()
  return db()
    .transaction()
    .execute(async (tx) => {
      let email = emailField(form)
      if (setup) {
        // Serialize simultaneous attempts even when there is no user row to lock yet.
        await sql`SELECT pg_advisory_xact_lock(928418,1)`.execute(tx)
        if (!validEmail(email) || !(await firstRun(tx))) return false
      } else {
        const { rows } = await sql<{ email: string }>`
        DELETE FROM studio_invitations WHERE digest=${digest(token).toString('hex')} AND expires_at>now()
        RETURNING email`.execute(tx)
        if (!rows.length) return false
        email = rows[0].email
      }
      await client(tx, url.origin, true).api.signUpEmail({
        body: { email, password, name },
        headers: request.headers
      })
      return true
    })
}

export async function confirmPassword(form: FormData) {
  const { request, locals } = getRequestEvent()
  if (!locals.user || !(await allowed('confirm', locals.user.id))) return false
  try {
    await auth().verifyPassword({
      headers: request.headers,
      body: { password: field(form, 'currentPassword') }
    })
    return true
  } catch {
    return false
  }
}

export async function invite(email: string, actor: string) {
  const token = randomBytes(32).toString('base64url')
  const { rows } = await sql`INSERT INTO studio_invitations (email,digest,invited_by)
    SELECT ${email},${digest(token).toString('hex')},id FROM studio_users WHERE id=${actor} AND active
    AND NOT EXISTS (SELECT 1 FROM studio_users WHERE email=${email})
    ON CONFLICT (email) DO UPDATE SET id=gen_random_uuid(), digest=excluded.digest,
    invited_by=excluded.invited_by, expires_at=excluded.expires_at RETURNING id`.execute(db())
  return rows.length ? token : null
}

export function changeAccess(actor: string, id: string, active: boolean) {
  return db()
    .transaction()
    .execute(async (tx) => {
      // Lock in a consistent order. Two users disabling each other cannot remove the last login.
      const { rows } = await sql<{ id: string; active: boolean }>`
      SELECT id, active FROM studio_users WHERE id IN (${actor},${id}) ORDER BY id FOR UPDATE`.execute(
        tx
      )
      if (rows.length !== 2 || !rows.some((row) => row.id === actor && row.active)) return false
      await sql`UPDATE studio_users SET active=${active},"updatedAt"=now() WHERE id=${id}`.execute(
        tx
      )
      if (!active) {
        await sql`DELETE FROM studio_sessions WHERE "userId"=${id}`.execute(tx)
        await sql`DELETE FROM studio_invitations WHERE invited_by=${id}`.execute(tx)
      }
      return true
    })
}
