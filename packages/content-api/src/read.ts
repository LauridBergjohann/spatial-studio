import type { General } from '@spatial-studio/core'

export function generalEndpoint(read: () => Promise<General | null>) {
  return async function GET() {
    const data = await read()
    const headers = { 'Cache-Control': 'no-store' }
    return data === null
      ? Response.json({ error: 'No published release.' }, { status: 404, headers })
      : Response.json(data, { headers })
  }
}
