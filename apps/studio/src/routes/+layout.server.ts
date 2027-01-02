import { projects, selectedProject } from '#lib/server/project'
import type { LayoutServerLoad } from './$types'

export const load: LayoutServerLoad = async ({ url, locals }) => ({
  user: locals.user ?? null,
  projectId: locals.user ? selectedProject(url) : 'default',
  projects: locals.user ? await projects().list() : []
})
