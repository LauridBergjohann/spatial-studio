import { mediaResponse } from '@spatial-studio/content-api/images'
import { mediaStore } from '@spatial-studio/storage/media'
import { projects, selectedProject } from '#lib/server/project'
import type { RequestHandler } from './$types'
let store: ReturnType<typeof mediaStore> | undefined
export const GET: RequestHandler = async ({ url, params, request }) => {
  const project = selectedProject(url)
  return mediaResponse(
    url,
    params.path ?? '',
    project,
    await projects().library(project),
    async (file, range) => {
      store ??= mediaStore(process.env)
      return (await store.object(project, file.id).get(range)).Body!.transformToWebStream()
    },
    false,
    request.headers.get('range')
  )
}
