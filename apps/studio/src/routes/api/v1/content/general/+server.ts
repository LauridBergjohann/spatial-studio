import { generalEndpoint } from '@spatial-studio/content-api/read'
import { draft, selectedProject } from '#lib/server/project'
import type { RequestHandler } from './$types'

export const GET: RequestHandler = ({ url }) =>
  generalEndpoint(async () => (await draft(selectedProject(url))).project)()
