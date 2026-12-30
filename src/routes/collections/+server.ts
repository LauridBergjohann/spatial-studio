import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { ContentError } from '#lib/content.js';
import { catalogue, writeDomain } from '#lib/server/domain-edit.js';
import { replaceKit } from '#lib/server/replacement.js';
import { transaction } from '#lib/server/db.js';
async function handle(work: () => Promise<unknown>) {
  try {
    return json(await work());
  } catch (e) {
    const message = e instanceof ContentError ? e.message : 'Eingabe oder Datei prüfen';
    return json({ message }, { status: message.includes('Versionskonflikt') ? 409 : 400 });
  }
}
export const GET: RequestHandler = ({ url }) =>
  handle(() => transaction((c) => catalogue(c, url.searchParams)));
export const POST: RequestHandler = ({ request }) =>
  handle(async () => {
    const q = await request.json();
    return ['compare', 'adopt'].includes(q.action)
      ? replaceKit(q)
      : transaction((c) => writeDomain(c, q));
  });
