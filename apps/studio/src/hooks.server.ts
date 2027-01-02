import { dev } from '$app/env'
import type { Handle } from '@sveltejs/kit/hooks'

// Until Studio has accounts, deny remote access to both pages and draft APIs.
export const handle: Handle = ({ event, resolve }) => {
  const { url, request } = event
  if (url.pathname === '/health') return resolve(event)
  if (
    process.env.VERCEL === '1' ||
    (!dev && process.env.STUDIO_LOCAL_EDITING !== 'true') ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  ) {
    return new Response('Studio is only available in a local workspace.', { status: 403 })
  }
  if (request.method === 'POST' && request.headers.get('origin') !== url.origin) {
    return new Response('Invalid origin.', { status: 403 })
  }
  return resolve(event)
}
