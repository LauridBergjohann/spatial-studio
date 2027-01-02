import { fail, redirect } from '@sveltejs/kit'
import { allowed, auth, emailField, field, firstRun, register, validEmail } from '#lib/server/auth'
import type { Actions, PageServerLoad } from './$types'

export const load: PageServerLoad = async () => ({ setup: await firstRun() })

export const actions = {
  default: async ({ request }) => {
    const form = await request.formData()
    const email = emailField(form)
    const setup = await firstRun()
    if (!(await allowed(setup ? 'setup' : 'login', setup ? 'first' : email)))
      return fail(429, { message: 'Too many attempts. Try again in ten minutes.' })
    const denied = () =>
      fail(400, {
        message: setup
          ? 'Check the setup token, name, email and matching passwords.'
          : 'Check your email and password or contact another studio user.'
      })
    if (!validEmail(email)) return denied()
    try {
      if (setup) {
        if (!(await register(form, true))) return denied()
      } else {
        await auth().signInEmail({
          body: { email, password: field(form, 'password') },
          headers: request.headers
        })
      }
    } catch {
      return denied()
    }
    redirect(303, '/')
  }
} satisfies Actions
