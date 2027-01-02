import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'
import postgres from 'postgres'

// Run against a fresh, disposable Studio branch only. No fallback to app .env files.
test('Studio enrollment, sessions, invitations and access across projects', async () => {
  const { TEST_STUDIO_URL, TEST_PUBLISH_URL } = process.env
  assert.ok(TEST_STUDIO_URL && TEST_PUBLISH_URL, 'Supply disposable Studio and Delivery branches.')
  const random = () => randomBytes(32).toString('base64url')
  const token = random()
  const origin = 'http://127.0.0.1:5186'
  const database = postgres(TEST_STUDIO_URL, { prepare: false })
  const request = (path: string, cookie = '', data?: Record<string, string>, source = origin) =>
    fetch(origin + path, {
      redirect: 'manual',
      headers: { cookie, accept: 'text/html', origin: source },
      ...(data ? { method: 'POST', body: new URLSearchParams(data) } : {})
    })
  const cookie = (response: Response) => {
    const value = response.headers
      .getSetCookie()
      .find((s) => s.startsWith('spatial-studio.session_token='))
      ?.split(';')[0]
    assert.ok(value, 'Expected session cookie')
    return value
  }
  const server = spawn(process.execPath, ['apps/studio/build'], {
    env: {
      HOST: '127.0.0.1',
      PORT: '5186',
      ORIGIN: origin,
      STUDIO_LOCAL_EDITING: 'true',
      DATABASE_URL: TEST_STUDIO_URL,
      PUBLISH_DATABASE_URL: TEST_PUBLISH_URL,
      BETTER_AUTH_SECRET: random(),
      STUDIO_SETUP_TOKEN: token,
      SystemRoot: process.env.SystemRoot
    },
    stdio: 'ignore'
  })
  try {
    for (let i = 0; i < 80; i++) {
      if (server.exitCode !== null) throw new Error('Build Studio and free port 5186 first.')
      const ready = await request('/health').catch(() => null)
      if (ready?.ok) break
      await delay(250)
    }
    const [{ empty }] = await database`SELECT NOT EXISTS(SELECT 1 FROM studio_users) AS empty`
    assert.ok(empty, 'Use a fresh disposable Studio branch.')
    const api = '/api/v1/content/general'
    assert.equal((await request(api)).status, 401)
    assert.equal((await request('/developer')).headers.get('location'), '/login')
    assert.equal((await request('/?/create', '', { name: 'Anonymous' })).status, 401)
    assert.equal((await request('/api/auth/sign-up/email', '', {})).status, 401)
    assert.equal((await request('/login', '', {}, 'https://example.invalid')).status, 403)
    const password = random()
    const first = {
      email: 'first@example.invalid',
      password,
      name: 'First',
      confirm: password,
      token
    }
    assert.equal((await request('/login', '', { ...first, token: 'incorrect' })).status, 400)
    const attempts = await Promise.all(
      [first, { ...first, email: 'race@example.invalid' }].map((body) =>
        request('/login', '', body)
      )
    )
    assert.deepEqual(attempts.map((r) => r.status).sort(), [303, 400])
    const owner = cookie(attempts.find((r) => r.status === 303)!)
    const [account] = await database`SELECT id,email FROM studio_users`
    assert.equal(
      (await request('/login', '', { ...first, email: 'late@example.invalid' })).status,
      400
    )
    assert.equal(
      (
        await request('/users?/access', owner, {
          id: account.id,
          active: 'false',
          currentPassword: password
        })
      ).status,
      400
    )
    const created = await request('/?/create', owner, { name: 'Team project' })
    assert.equal(created.status, 303)
    const project = new URL(created.headers.get('location')!, origin).search
    const invite = { email: 'guest@example.invalid', currentPassword: password }
    assert.equal(
      (await request('/users?/invite', owner, { ...invite, currentPassword: 'incorrect' })).status,
      403
    )
    const issue = async () => {
      const reply = await request('/users?/invite', owner, invite)
      assert.equal(reply.status, 200)
      const code = (await reply.text()).match(/\/join#([A-Za-z0-9_-]{43})/)?.[1]
      assert.ok(code, 'Expected one-time invitation link')
      return code
    }
    const old = await issue()
    const current = await issue()
    const guestPassword = random()
    const guest = { name: 'Guest', password: guestPassword, confirm: guestPassword, token: current }
    assert.equal((await request('/join', '', { ...guest, token: old })).status, 400)
    const joined = await request('/join', '', guest)
    assert.equal(joined.status, 303)
    const session = cookie(joined)
    assert.equal((await request('/join', '', guest)).status, 400)
    assert.equal((await request(api + project, session)).status, 200)
    assert.equal(
      (
        await request('/?/save&' + project.slice(1), session, {
          revision: '1',
          name: 'Shared',
          language: 'en'
        })
      ).status,
      200
    )
    const [second] = await database`SELECT id FROM studio_users WHERE email=${invite.email}`
    const [saved] =
      await database`SELECT actor FROM studio_changes WHERE kind='saved' AND project_id=${project.slice(9)}`
    assert.equal(saved.actor, second.id)
    const login = { email: invite.email, password: guestPassword }
    const other = cookie(await request('/login', '', login))
    assert.equal(
      (await request('/profile?/revoke', session, { currentPassword: guestPassword })).status,
      200
    )
    assert.equal((await request(api, other)).status, 401)
    const change = (id: string, currentPassword: string, active = 'false') => ({
      id,
      active,
      currentPassword
    })
    assert.equal((await request('/users?/access', owner, change(second.id, password))).status, 200)
    assert.equal((await request(api, session)).status, 401)
    assert.equal((await request('/login', '', login)).status, 400)
    assert.equal(
      (await request('/users?/access', owner, change(second.id, password, 'true'))).status,
      200
    )
    assert.equal((await request(api, session)).status, 401)
    const fresh = cookie(await request('/login', '', login))
    const actions = await Promise.all([
      request('/users?/access', owner, change(second.id, password)),
      request('/users?/access', fresh, change(account.id, guestPassword))
    ])
    assert.equal(actions.filter((r) => r.status === 200).length, 1)
    assert.equal((await database`SELECT id FROM studio_users WHERE active`).length, 1)
    const remaining = actions[0].status === 200 ? owner : fresh
    assert.equal((await request('/profile?/logout', remaining, {})).status, 303)
    assert.equal((await request(api, remaining)).status, 401)
  } finally {
    if (server.exitCode === null) {
      const closed = once(server, 'exit')
      server.kill()
      await closed
    }
    await database.end()
  }
})
