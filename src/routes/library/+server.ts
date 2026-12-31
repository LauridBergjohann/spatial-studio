import { addVideo, films } from '#lib/server/videos.js';
import { deletion, erase, cleanup } from '#lib/server/removal.js';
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
  handle(() =>
    p.has('videos')
      ? transaction(films)
      : p.has('deletion')
        ? transaction((c) => deletion(c, p.get('deletion')!))
        : p.has('file')
          ? transaction(async (c) =>
              detail(
                c,
                (await c.query('SELECT media_id FROM assets WHERE id=$1', [p.get('file')])).rows[0]
                  ?.media_id
              )
            )
          : p.has('id')
            ? transaction((c) => detail(c, p.get('id')!))
            : browse(p)
  );
export const POST: RequestHandler = ({ request }) =>
  handle(async () =>
    request.headers.get('content-type')?.startsWith('multipart/')
      ? receive(await request.formData())
      : request
          .json()
          .then(async (input) =>
            input?.action === 'video'
              ? addVideo(input)
              : input?.action === 'delete'
                ? erase(input)
                : input?.action === 'cleanup'
                  ? cleanup()
                  : commandFor(input)
          )
  );
