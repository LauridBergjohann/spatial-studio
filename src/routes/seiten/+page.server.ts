import { fail } from '@sveltejs/kit';
import type { Actions } from './$types';
import { ingest } from '#lib/server/library.js';
import { prepareImage, limit } from '#lib/server/media.js';
import { transaction } from '#lib/server/db.js';
import { ContentError } from '#lib/content.js';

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
  upload: ({ request }) =>
    handle(async () => {
      const form = await request.formData();
      const file = form.get('image');
      if (!(file instanceof File) || !file.size || file.size > limit)
        throw new ContentError('Bild bis 12 MiB auswählen.');
      const data = Buffer.from(await file.arrayBuffer());
      const image = await prepareImage(data, file.name, file.type);
      return transaction(async (client) => {
        const result = await ingest(
          client,
          image,
          String(form.get('retry') ?? crypto.randomUUID()),
          undefined,
          { spec: { size: image.data.length } }
        );
        return { ...image.asset, id: result.file };
      });
    })
} satisfies Actions;
