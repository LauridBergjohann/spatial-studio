import { fail, redirect } from '@sveltejs/kit'
import { allowed, field, register } from '#lib/server/auth'
import type { Actions } from './$types'

export const actions = {
  default: async ({ request }) => {
    const form = await request.formData()
    if (!(await allowed('join', field(form, 'token'))))
      return fail(429, { message: 'Too many attempts. Try again in ten minutes.' })
    const denied = () =>
      fail(400, { message: 'Check your details or ask for a new invitation link.' })
    try {
      if (!(await register(form, false))) return denied()
    } catch {
      return denied()
    }
    redirect(303, '/')
  }
} satisfies Actions
