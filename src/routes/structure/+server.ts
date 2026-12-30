import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { ZodError } from 'zod';
import { ContentError } from '#lib/content.js';
import { transaction } from '#lib/server/db.js';
import { outline, edit } from '#lib/server/structure.js';
async function handle(work: () => Promise<unknown>) {
  try {
    return json(await work());
  } catch (e) {
    const message =
      e instanceof ContentError
        ? e.message
        : e instanceof ZodError
          ? 'Eingabe prüfen · ' + e.issues[0]?.path.join(' / ')
          : 'Aktion fehlgeschlagen. Daten und Verbindung prüfen.';
    return json({ message }, { status: /konflikt|veraltet|inzwischen/i.test(message) ? 409 : 400 });
  }
}

export const GET: RequestHandler = ({ url }) =>
  handle(() => transaction((c) => outline(c, url.searchParams)));
export const POST: RequestHandler = ({ request }) =>
  handle(async () => {
    const q = await request.json();
    return transaction((c) => edit(c, q));
  });
