import { json } from '@sveltejs/kit';
import { requestPath } from '#lib/api-spec.js';
import type { RequestHandler } from './$types';
// The session is checked by hooks.server. Construct the path from known operations.
// Never accept an upstream URL, a header, a request body to forward or a preview token.
export const POST: RequestHandler = async ({ request, fetch }) => {
  let path: string;
  try {
    const { operation, values } = await request.json();
    path = requestPath(operation, values);
  } catch {
    return json({ error: 'invalid_parameters' }, { status: 400 });
  }
  const result = await fetch(path, {
    credentials: 'omit',
    redirect: 'error',
    headers: { authorization: 'Bearer ' + process.env.DELIVERY_KEY }
  });
  if (!result.headers.get('content-type')?.includes('application/json'))
    return json({ error: 'delivery_unavailable' }, { status: 502 });
  return json(await result.json(), { status: result.status });
};
