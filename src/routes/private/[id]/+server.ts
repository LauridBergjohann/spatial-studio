import { imageResponse } from '#lib/server/media.js';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = ({ params }) => imageResponse(params.id, false);
