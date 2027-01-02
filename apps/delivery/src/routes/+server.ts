import { generalPath, mediaPath, openApiPath } from '@spatial-studio/content-api/openapi'

export function GET() {
  return Response.json({
    service: 'Spatial Delivery',
    endpoints: { health: '/health', media: mediaPath, general: generalPath, openapi: openApiPath }
  })
}
