import { error, fail, redirect } from '@sveltejs/kit';
import { transaction } from '#lib/server/db.js';
import { activate, preview } from '#lib/server/publication.js';
import type { Actions, PageServerLoad } from './$types';
export const load: PageServerLoad = ({ params }) =>
  transaction(async (c) => {
    const r = await preview(c, params.id).catch(() => error(404, 'Vorschau nicht verfügbar'));
    return {
      id: params.id,
      base: r.base,
      differences: r.differences,
      resources: r.outputs
        .filter((p) => p.locale === 'de' && p.payload.profile && p.payload.profile !== 'timeline')
        .map((p) => p.payload),
      posts: r.outputs.filter((p) => p.article_date).map((p) => p.payload)
    };
  });
export const actions: Actions = {
  default: async ({ params }) => {
    try {
      await transaction(async (c) => {
        await preview(c, params.id);
        await activate(c, params.id);
      });
    } catch {
      return fail(409, { message: 'Freigabe nicht mehr gültig. Stand neu prüfen.' });
    }
    redirect(303, '/');
  }
};
