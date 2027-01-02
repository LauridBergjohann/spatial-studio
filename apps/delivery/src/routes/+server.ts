export function GET() {
  return Response.json({
    service: 'Spatial Delivery',
    endpoints: { health: '/health', general: '/api/v1/content/general' }
  })
}
