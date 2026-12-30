import assert from 'node:assert/strict';
import { betterAuth } from 'better-auth';
import { testUtils } from 'better-auth/plugins';
import { options } from '../src/lib/server/auth.ts';
import { db, transaction } from '../src/lib/server/db.ts';
import type { Browser } from '@playwright/test';
// Test helpers exist in this isolated process only, never on the running HTTP server.
export async function owner(browser: Browser) {
  assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
  const userId = await transaction(async (c) => (await c.query('SELECT id FROM "user"')).rows[0].id);
  const auth = betterAuth({ ...options, plugins: [testUtils()] });
  const { test } = await auth.$context;
  const login = await test.login({ userId });
  const context = await browser.newContext({
    baseURL: options.baseURL,
    viewport: { width: 1480, height: 940 },
    permissions: ['clipboard-read', 'clipboard-write']
  });
  await context.addCookies(login.cookies);
  const page = await context.newPage();
  const close = async () => {
    await context.close();
    await db.query('DELETE FROM session WHERE id=$1', [login.session.id]);
  };
  return { page, context, close };
}
