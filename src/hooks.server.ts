import type { Handle } from '@sveltejs/kit/hooks';
import { json } from '@sveltejs/kit';
import { session } from '#lib/server/session.js';
import { previewOwner } from '#lib/server/proof.js';
import { deliveryAccess } from '#lib/server/access.js';

export const handle: Handle = async ({ event, resolve }) => {
  const route = event.route.id;
  const { request } = event;
  const headers = { 'Cache-Control': 'private, no-store' };
  if (route === '/media/[id]') return resolve(event);
  if (route?.startsWith('/api/v1/')) {
    const denial = deliveryAccess(request.headers.get('authorization'), request.method);
    if (denial)
      return json(
        { error: denial.error },
        { status: denial.status, headers: { ...headers, ...denial.headers } }
      );
  } else if (
    !['GET', 'HEAD'].includes(request.method) &&
    request.headers.get('origin') !== process.env.ORIGIN
  ) {
    return new Response(null, { status: 403, headers });
  } else if (route !== '/login') {
    if (!route || route.startsWith('/api/auth')) return new Response(null, { status: 404, headers });
    const owner = await session.api.getSession({ headers: request.headers });
    if (owner) Object.assign(event.locals, { ownerSession: owner.session.id });
    if (!owner)
      return request.method !== 'GET' ||
        route.startsWith('/proof/') ||
        route === '/structure' ||
        route === '/collections' ||
        route === '/spatial' ||
        route.startsWith('/private-decoder/') ||
        route === '/resources' ||
        route === '/library' ||
        route.startsWith('/thumb/') ||
        route.startsWith('/private/') ||
        route.startsWith('/preview/')
        ? new Response(null, { status: 401, headers })
        : new Response(null, { status: 303, headers: { ...headers, location: '/login' } });
  }
  const owner = (event.locals as { ownerSession?: string }).ownerSession;
  const response = await (owner ? previewOwner.run(owner, () => resolve(event)) : resolve(event));
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Referrer-Policy', 'same-origin');
  response.headers.set('X-Frame-Options', route?.startsWith('/proof/') ? 'SAMEORIGIN' : 'DENY');
  return response;
};
