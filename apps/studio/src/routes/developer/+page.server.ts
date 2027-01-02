import { dev } from '$app/env'
import { selectedProject } from '#lib/server/project'
import { deliveryTarget, inspectContent } from '#lib/server/explorer'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = ({ fetch, url, depends }) => {
  depends('studio:content')
  const project = selectedProject(url)
  const delivery = deliveryTarget(project, process.env, dev && !process.env.STUDIO_ORIGIN)
  return inspectContent(project, url, fetch, delivery)
}
