import { siteSelection, type Selection } from '#lib/site-query.js';
import { selectedSite } from '#lib/server/site-selection.js';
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
  let selection: Selection | null;
  try {
    selection = siteSelection(p);
  } catch {
    return json({ error: 'invalid_selection' }, { status: 400 });
  }
  const ticket = request.headers.get('x-studio-proof');
  if (ticket !== null) {
    if (selection) return json({ error: 'invalid_selection' }, { status: 400 });
    const data = await redeem(ticket, l, path);
    return data ? deliveryJson(data) : json({ error: 'missing' }, { status: 404 });
  }
  const discovery = path === null && p.get('view') === 'discovery';
  const data = await published(l, path, discovery, model, selection?.parts);
  if ((path !== null || model !== null) && data.version === 1 && 'content' in data && !data.content)
    return json({ error: 'missing' }, { status: 404 });
  if (!selection || data.version !== 1) return deliveryJson(data);
  const output = selectedSite(data, l, selection, discovery);
  return output ? deliveryJson(output) : json({ error: 'missing_section' }, { status: 404 });
}
