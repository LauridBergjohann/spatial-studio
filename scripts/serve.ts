import { createServer } from 'node:http';
import { deliveryAccess } from '../src/lib/server/access.ts';

const port = Number(process.env.PORT);
if (process.env.ORIGIN !== 'http://127.0.0.1:' + port) throw new Error('Lokale ORIGIN und PORT prüfen.');
const { handler } = await import(new URL('../build/handler.js', import.meta.url).href);
createServer((req, res) => {
  // Reject API writes before Kit treats a bodyless request as a cross-site form.
  // This branch can only deny access. Reads and all form actions go through Kit.
  const method = req.method ?? 'GET';
  if (
    !['GET', 'HEAD'].includes(method) &&
    /^\/api\/v1\/(?:posts|resolve|site|collections|openapi\.json)(?:[/?]|$)/.test(req.url ?? '')
  ) {
    const denial = deliveryAccess(req.headers.authorization, method)!;
    res.writeHead(denial.status, {
      ...denial.headers,
      'Content-Type': 'application/json',
      'Cache-Control': 'private, no-store'
    });
    res.end(JSON.stringify({ error: denial.error }));
    return;
  }
  handler(req, res, () => {
    res.writeHead(404);
    res.end();
  });
}).listen(port, '127.0.0.1', () => console.log('Spatial Studio · ' + process.env.ORIGIN));
