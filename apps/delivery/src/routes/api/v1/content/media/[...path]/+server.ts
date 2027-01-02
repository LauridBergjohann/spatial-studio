import { mediaResponse } from '@spatial-studio/content-api/images'
import { mediaStore } from '@spatial-studio/storage/media'
import { releaseStore, publishedLibrary, type ReleaseStore } from '@spatial-studio/storage/releases'
import type { RequestHandler } from './$types'
let store: ReturnType<typeof mediaStore> | undefined
let db: ReleaseStore | undefined
export const GET: RequestHandler = async ({ url, params, request }) => {
  const project = process.env.SPATIAL_PROJECT_ID
  if (!project) throw Error('Missing project ID.')
  db ??= releaseStore(process.env.DATABASE_URL)
  return mediaResponse(
    url,
    params.path ?? '',
    project,
    await publishedLibrary(db, project),
    async (file, range) => {
      store ??= mediaStore(process.env)
      return (await store.object(project, file.id).get(range)).Body!.transformToWebStream()
    },
    true,
    request.headers.get('range')
  )
}
