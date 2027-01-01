import { collections } from '#lib/server/collection-delivery.js';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = ({ url, params }) => collections(url, params.typeId, params.entryId);
