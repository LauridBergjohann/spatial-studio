import { redirect } from '@sveltejs/kit';
import { session } from '#lib/server/session.js';
import { list, create } from '#lib/server/editorial.js';
import type { Actions } from './$types';
export const load = async () => ({ posts: await list() });
export const actions: Actions = {
  create: async () => redirect(303, '/editor/' + (await create())),
  logout: async ({ request }) => {
    await session.api.signOut({ headers: request.headers });
    redirect(303, '/login');
  }
};
