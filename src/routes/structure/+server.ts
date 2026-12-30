import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { ZodError } from 'zod';
import { ContentError } from '#lib/content.js';
import { transaction } from '#lib/server/db.js';
import { grant, ownerId } from '#lib/server/proof.js';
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
export const POST: RequestHandler = ({ request, locals }) =>
  handle(async () => {
    const q = await request.json();
    return transaction(async (c) => {
      const owner = ownerId(locals);
      if (q.action === 'revoke') {
        await c.query('DELETE FROM studio_preview WHERE release_id=$1 AND owner_session=$2', [
          q.release,
          owner
        ]);
        return {};
      }
      if (q.action === 'activate') await grant(c, q.release, owner);
      const result = await edit(c, q);

      return result;
    });
  });
