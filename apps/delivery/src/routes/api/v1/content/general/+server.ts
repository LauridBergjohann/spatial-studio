import { generalEndpoint } from '@spatial-studio/content-api/read'
import { readPublished, releaseStore, type ReleaseStore } from '@spatial-studio/storage/releases'

let store: ReleaseStore | undefined

export const GET = generalEndpoint(async () => {
  const id = process.env.SPATIAL_PROJECT_ID
  if (!id) throw new Error('Delivery requires SPATIAL_PROJECT_ID.')
  store ??= releaseStore(process.env.DATABASE_URL)
  return (await readPublished(store, id))?.project ?? null
})
