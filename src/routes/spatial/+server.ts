import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { ContentError } from '#lib/content.js';
import { transaction } from '#lib/server/db.js';
import { room, writeRoom } from '#lib/server/space-editor.js';
import { ZodError } from 'zod';
export const GET: RequestHandler = async ({ url }) =>
  json(await transaction((c) => room(c, url.searchParams)));
export const POST: RequestHandler = async ({ request }) => {
  try {
    const q = await request.json();
    return json(await transaction((c) => writeRoom(c, q)));
  } catch (e) {
    const message =
      e instanceof ContentError
        ? e.message
        : e instanceof ZodError
          ? 'Eingabe prüfen · ' + e.issues[0]?.path.join('/')
          : 'Änderung nicht gespeichert. Daten und Verbindung prüfen.';
    return json({ message }, { status: message.includes('Versionskonflikt') ? 409 : 400 });
  }
};
