import { generalPath, openApiPath } from '@spatial-studio/content-api/openapi'

export function GET() {
  return Response.json({
    service: 'Spatial Delivery',
    endpoints: { health: '/health', general: generalPath, openapi: openApiPath }
  })
}
