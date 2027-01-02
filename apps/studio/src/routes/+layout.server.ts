import { projects, selectedProject } from '#lib/server/project'
import type { LayoutServerLoad } from './$types'

export const load: LayoutServerLoad = async ({ url }) => ({
  projectId: selectedProject(url),
  projects: await projects().list()
})
