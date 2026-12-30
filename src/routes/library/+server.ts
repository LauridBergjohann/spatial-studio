import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { ZodError } from 'zod';
import { ContentError } from '#lib/content.js';
import { transaction } from '#lib/server/db.js';
import { browse, receive, commandFor, detail } from '#lib/server/library.js';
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
    return json({ message }, { status: message.includes('konflikt') ? 409 : 400 });
  }
}
export const GET: RequestHandler = ({ url: { searchParams: p } }) =>
  handle(() => (p.has('id') ? transaction((c) => detail(c, p.get('id')!)) : browse(p)));
export const POST: RequestHandler = ({ request }) =>
  handle(async () =>
    request.headers.get('content-type')?.startsWith('multipart/')
      ? receive(await request.formData())
      : commandFor(await request.json())
  );
