import { fail } from '@sveltejs/kit'
import { sql } from 'kysely'
import {
  changeAccess,
  confirmPassword,
  db,
  emailField,
  field,
  invite,
  validEmail
} from '#lib/server/auth'
import type { Actions, PageServerLoad } from './$types'

export const load: PageServerLoad = async () => {
  const users = await sql<{ id: string; email: string; name: string; active: boolean }>`
    SELECT id,email,name,active FROM studio_users ORDER BY active DESC,lower(name)`.execute(db())
  const pending = await sql<{ id: string; email: string; expires_at: Date }>`
    SELECT id,email,expires_at FROM studio_invitations WHERE expires_at>now() ORDER BY expires_at`.execute(
    db()
  )
  return { users: users.rows, pending: pending.rows }
}

const denied = () =>
  fail(403, { message: 'Check your current password or try again in ten minutes.' })
export const actions = {
  invite: async ({ locals, request, url }) => {
    const form = await request.formData()
    const email = emailField(form)
    if (!validEmail(email)) return fail(400, { message: 'Enter a valid email address.' })
    if (!(await confirmPassword(form))) return denied()
    const token = await invite(email, locals.user!.id)
    if (!token) return fail(409, { message: 'This email already belongs to a studio user.' })
    return { link: url.origin + '/join#' + token, email }
  },
  cancel: async ({ request }) => {
    const form = await request.formData()
    if (!(await confirmPassword(form))) return denied()
    await sql`DELETE FROM studio_invitations WHERE id::text=${field(form, 'id')}`.execute(db())
    return { message: 'Invitation revoked.' }
  },
  access: async ({ locals, request }) => {
    const form = await request.formData()
    if (!(await confirmPassword(form))) return denied()
    const active = field(form, 'active')
    if (
      !['true', 'false'].includes(active) ||
      !(await changeAccess(locals.user!.id, field(form, 'id'), active === 'true'))
    )
      return fail(400, { message: 'You cannot change access for this account.' })
    return {
      message: active === 'true' ? 'User reactivated.' : 'User deactivated and sessions revoked.'
    }
  }
} satisfies Actions
