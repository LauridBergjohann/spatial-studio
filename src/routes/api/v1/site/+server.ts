import { json } from '@sveltejs/kit';
import { published } from '#lib/server/frame.js';
export async function GET({ url }: { url: URL }) {
  const p = url.searchParams,
    l = p.get('locale'),
    path = p.get('path');
  if (
    (l !== 'de' && l !== 'en') ||
    p.getAll('locale').length !== 1 ||
    p.getAll('path').length > 1 ||
    (path !== null && path !== '' && !/^[a-z0-9]+([/-][a-z0-9]+)*$/.test(path))
  )
    return json({ error: 'invalid_route' }, { status: 400 });
  const data = await published(l, path);
  if (path !== null && data.version === 1 && 'content' in data && !data.content)
    return json({ error: 'missing' }, { status: 404 });
  return json(data);
}
