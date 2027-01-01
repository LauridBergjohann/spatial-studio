import { json } from '@sveltejs/kit';
import { openapi } from '#lib/api-spec.js';
export const GET = () => json(openapi);
