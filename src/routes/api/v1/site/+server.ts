import { json } from '@sveltejs/kit';
import { redeem } from '#lib/server/proof.js';
import { deliveryJson } from '#lib/server/delivery.js';
import { published } from '#lib/server/frame.js';
export async function GET({ url, request }: { url: URL; request: Request }) {
  const p = url.searchParams,
    l = p.get('locale'),
    model = p.get('model'),
    path = p.get('path');
  if (
    (l !== 'de' && l !== 'en') ||
    p.getAll('locale').length !== 1 ||
    (model !== null &&
      (path !== null || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(model) || p.getAll('model').length !== 1)) ||
    p.getAll('path').length > 1 ||
    (path !== null && path !== '' && !/^[a-z0-9]+([/-][a-z0-9]+)*$/.test(path))
  )
    return json({ error: 'invalid_route' }, { status: 400 });
  const ticket = request.headers.get('x-studio-proof');
  if (ticket !== null) {
    const data = await redeem(ticket, l, path);
    return data ? deliveryJson(data) : json({ error: 'missing' }, { status: 404 });
  }
  const data = await published(l, path, path === null && p.get('view') === 'discovery', model);
  if ((path !== null || model !== null) && data.version === 1 && 'content' in data && !data.content)
    return json({ error: 'missing' }, { status: 404 });
  return deliveryJson(data);
}
