import { redirect, fail } from '@sveltejs/kit';
import { session } from '#lib/server/session.js';
import type { Actions } from './$types';

import { db } from '#lib/server/db.js';
export async function load() {
  const owner = await db.query('SELECT 1 FROM "user"');
  return { needsSetup: !owner.rowCount };
}
export const actions = {
  default: async ({ request }) => {
    const data = await request.formData();
    try {
      await session.api.signInEmail({
        body: { email: String(data.get('email')), password: String(data.get('password')) },
        headers: request.headers
      });
    } catch {
      return fail(400, { error: 'E-Mail-Adresse oder Passwort ist falsch.' });
    }
    redirect(303, '/');
  }
} satisfies Actions;
