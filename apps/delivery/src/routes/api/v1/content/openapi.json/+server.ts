import { contentSpec } from '@spatial-studio/content-api/openapi'

export function GET() {
  return Response.json(contentSpec('production'))
}
