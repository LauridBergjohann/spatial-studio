import { dev } from '$app/env'
import { redirect } from '@sveltejs/kit'
import type { Handle } from '@sveltejs/kit/hooks'
import { auth } from '#lib/server/auth'

export const handle: Handle = async ({ event, resolve }) => {
  const { url, request, route, locals } = event
  if (route.id === '/health') return resolve(event)
  const origin = process.env.STUDIO_ORIGIN
  if (
    origin
      ? !origin.startsWith('https://') || url.origin !== origin
      : process.env.VERCEL === '1' ||
        (!dev && process.env.STUDIO_LOCAL_EDITING !== 'true') ||
        !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  ) {
    return new Response('Studio is unavailable on this origin.', { status: 403 })
  }
  if (!['GET', 'HEAD'].includes(request.method) && request.headers.get('origin') !== url.origin) {
    return new Response('Invalid origin.', { status: 403 })
  }
  event.setHeaders({
    'cache-control': 'private, no-store',
    'referrer-policy': 'same-origin',
    'x-frame-options': 'DENY'
  })
  const result = await auth().getSession({ headers: request.headers })
  if (result?.user.active) {
    const { id, email, name } = result.user
    locals.user = { id, email, name }
    locals.sessionId = result.session.id
  }
  const login = route.id === '/login' || route.id === '/join'
  if (!locals.user && !login) {
    if (url.pathname.startsWith('/api/') || request.method !== 'GET')
      return Response.json(
        { message: 'Sign in required.' },
        { status: 401, headers: { 'cache-control': 'no-store' } }
      )
    redirect(303, '/login')
  }
  if (locals.user && login) redirect(303, '/')
  return resolve(event)
}
