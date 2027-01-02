import { generalEndpoint } from '@spatial-studio/content-api/read'
import { readPublished, releaseStore, type ReleaseStore } from '@spatial-studio/storage/releases'

let store: ReleaseStore | undefined

export async function GET() {
  const id = process.env.SPATIAL_PROJECT_ID
  if (!id) throw new Error('Delivery requires SPATIAL_PROJECT_ID.')
  store ??= releaseStore(process.env.DATABASE_URL)
  const release = await readPublished(store, id)
  const response = await generalEndpoint(async () => release?.project ?? null)()
  response.headers.set('X-Spatial-Project', id)
  if (release) response.headers.set('X-Spatial-Release', release.releaseId)
  return response
}
