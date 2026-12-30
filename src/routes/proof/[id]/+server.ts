import { transaction } from '#lib/server/db.js';
import { issue, ownerId, grant } from '#lib/server/proof.js';
import { href } from '#lib/routes.js';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = async ({ url, params, locals }) => {
  try {
    const l = url.searchParams.get('lang') === 'en' ? 'en' : 'de';
    const site = process.env.WEBSITE_ORIGIN!;
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(site)) throw Error();
    const owner = ownerId(locals);
    const { path, token } = await transaction((c) =>
      issue(c, params.id, owner, url.searchParams.get('document')!, l)
    );
    const r = await fetch(site + href(l, path), {
      headers: { 'x-studio-proof': token },
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(20000)
    });
    if (!r.ok || r.headers.get('x-studio-preview') !== 'rendered') throw Error();
    const html = (await r.text())
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/http:\/\/127\.0\.0\.1:\d+\/media\//g, process.env.ORIGIN + '/private/')
      .replace(
        '<head>',
        '<head><base href="' + site + '/"><meta name="robots" content="noindex,nofollow">'
      );
    await transaction((c) => grant(c, params.id, owner));
    return new Response(html, {
      headers: {
        'content-type': 'text/html;charset=utf-8',
        'X-Robots-Tag': 'noindex, nofollow',
        'Content-Security-Policy':
          `sandbox allow-same-origin; default-src 'none'; frame-ancestors 'self'; base-uri ` +
          site +
          `; style-src 'unsafe-inline' ` +
          site +
          `; img-src 'self' data: ` +
          site +
          '; font-src ' +
          site +
          ` data:; form-action 'none'`
      }
    });
  } catch {
    return new Response('Vorschau nicht verfügbar. Freigabe und Verbindung prüfen.', { status: 404 });
  }
};
