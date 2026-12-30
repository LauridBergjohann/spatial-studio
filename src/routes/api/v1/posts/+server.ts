import { deliver } from '#lib/server/delivery.js';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = ({ url }) => deliver(url);
