import type { RequestHandler } from './$types';
import { json } from '@sveltejs/kit';
import { ZodError } from 'zod';
import { ContentError } from '#lib/content.js';
import { examples, example } from '#lib/server/resources.js';
export const GET: RequestHandler = async () => json(await examples());
export const POST: RequestHandler = async ({ request }) => {
  try {
    return json(await example(await request.json()));
  } catch (e) {
    return json(
      {
        message:
          e instanceof ContentError
            ? e.message
            : e instanceof ZodError
              ? 'Auswahl prüfen · ' + e.issues[0]?.path.join('.')
              : 'Dateien und Eingaben prüfen.'
      },
      { status: 400 }
    );
  }
};
