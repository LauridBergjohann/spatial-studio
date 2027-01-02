import { fail, redirect } from '@sveltejs/kit'
import { allowed, auth, confirmPassword, db, field, validPassword } from '#lib/server/auth'
import { sql } from 'kysely'
import type { Actions, PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ locals }) => {
  const { rows } = await sql<{ id: string; started: Date; expires: Date }>`
    SELECT id,"createdAt" AS started,"expiresAt" AS expires FROM studio_sessions
    WHERE "userId"=${locals.user!.id} AND "expiresAt">now() ORDER BY "createdAt" DESC`.execute(db())
  return {
    profile: locals.user!,
    sessions: rows.map(({ id, ...dates }) => ({ ...dates, current: id === locals.sessionId }))
  }
}

export const actions = {
  logout: async ({ request }) => {
    await auth().signOut({ headers: request.headers })
    redirect(303, '/login')
  },
  rename: async ({ request }) => {
    const name = field(await request.formData(), 'name').trim()
    if (!name || name.length > 100) return fail(400, { message: 'Enter a display name.' })
    await auth().updateUser({ headers: request.headers, body: { name } })
    redirect(303, '/profile')
  },
  password: async ({ request, locals }) => {
    const form = await request.formData()
    const password = field(form, 'password')
    if (!validPassword(password) || password !== field(form, 'confirm'))
      return fail(400, { message: 'Enter matching passwords with at least 15 characters.' })
    if (!(await allowed('confirm', locals.user!.id)))
      return fail(429, { message: 'Too many attempts. Try again in ten minutes.' })
    try {
      await auth().changePassword({
        headers: request.headers,
        body: {
          currentPassword: field(form, 'currentPassword'),
          newPassword: password,
          revokeOtherSessions: true
        }
      })
    } catch {
      return fail(400, { message: 'Check your current password and try again.' })
    }
    return { message: 'Password changed. Other devices have been signed out.' }
  },
  revoke: async ({ request }) => {
    if (!(await confirmPassword(await request.formData())))
      return fail(403, { message: 'Check your current password or try again in ten minutes.' })
    await auth().revokeOtherSessions({ headers: request.headers })
    return { message: 'Other devices have been signed out.' }
  }
} satisfies Actions
