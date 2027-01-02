import { selectedProject } from '#lib/server/project'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ fetch, url }) => {
  const path = '/api/v1/content/general?project=' + selectedProject(url)
  const response = await fetch(path)
  return { path, status: response.status, body: await response.json() }
}
