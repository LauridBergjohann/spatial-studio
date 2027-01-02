import { contentSpec } from '@spatial-studio/content-api/openapi'
import type { RequestHandler } from './$types'

export const GET: RequestHandler = ({ url }) =>
  Response.json(contentSpec('authoring', url.protocol === 'https:'))
