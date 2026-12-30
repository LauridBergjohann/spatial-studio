import { json } from '@sveltejs/kit';
import { reader } from '#lib/server/db.js';
import { href } from '#lib/routes.js';

export async function GET({ url }: { url: URL }) {
  const params = url.searchParams;
  const l = params.get('locale'),
    ns = params.get('namespace'),
    path = params.get('path');
  if (
    ['locale', 'namespace', 'path'].some((k) => params.getAll(k).length !== 1) ||
    (l !== 'de' && l !== 'en') ||
    !ns ||
    !['de', 'en', 'go', 'neutral'].includes(ns) ||
    path === null ||
    (ns === 'go'
      ? !/^[A-Za-z0-9_-]{10}$/.test(path)
      : path !== '' && !/^[a-z0-9]+([/-][a-z0-9]+)*$/.test(path)) ||
    ((ns === 'de' || ns === 'en') && l !== ns)
  )
    return json({ error: 'invalid_route' }, { status: 400 });
  const r = (
    await reader.query(
      `SELECT canonical,share_path,public_id FROM delivery_routes
 WHERE namespace=$1 AND path=$2 AND locale=$3`,
      [ns, path, l]
    )
  ).rows[0];
  if (!r) return json({ kind: 'missing' }, { status: 404 });
  const canonical = href(l, r.canonical);
  return json({
    kind: ns === l && r.canonical === path ? 'page' : 'redirect',
    location: canonical,
    sharePath: r.share_path,
    id: r.public_id
  });
}
