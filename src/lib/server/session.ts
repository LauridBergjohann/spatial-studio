import { betterAuth } from 'better-auth';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { getRequestEvent } from '$app/server';
import { options } from './auth.ts';
export const session = betterAuth({ ...options, plugins: [sveltekitCookies(getRequestEvent)] });
