import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { loadDocument, save } from '#lib/server/editorial.js';
import { registerFiles } from '#lib/server/publication.js';
import { storeImage, limit } from '#lib/server/media.js';
import { transaction } from '#lib/server/db.js';
import { ContentError } from '#lib/content.js';

export const load = (async ({ params }) => {
  const result = await loadDocument(params.id);
  if (!result.document) error(404, 'Beitrag nicht gefunden');
  return result;
}) satisfies PageServerLoad;
async function handle<T>(fn: () => Promise<T>) {
  try {
    return await fn();
  } catch (err) {
    return fail(400, {
      message:
        err instanceof ContentError
          ? err.message
          : 'Vorgang fehlgeschlagen. Daten und lokale Verbindung prüfen.'
    });
  }
}
export const actions = {
  check: ({ request, params }) => handle(async () => save(params.id, await request.formData(), 'check')),
  save: ({ request, params }) => handle(async () => save(params.id, await request.formData(), false)),
  publish: ({ request, params }) => handle(async () => save(params.id, await request.formData(), true)),
  upload: ({ request }) =>
    handle(async () => {
      const file = (await request.formData()).get('image');
      if (!(file instanceof File) || !file.size || file.size > limit)
        throw new ContentError('Bild bis 12 MiB auswählen.');
      const data = Buffer.from(await file.arrayBuffer());
      return transaction(async (client) => {
        const result = await storeImage(data, file.name, client, file.type);
        await registerFiles(client);
        return result;
      });
    })
} satisfies Actions;
