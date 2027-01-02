import { dev } from '$app/env'
import { error, fail, type RequestEvent } from '@sveltejs/kit'
import { parseGeneral } from '@spatial-studio/core'
import { publishGeneral } from '@spatial-studio/publishing'
import { saveDraft } from '@spatial-studio/storage/write'
import { draft, draftDirectory, published, publishedDirectory } from '#lib/server/project'
import type { Actions, PageServerLoad } from './$types'

// Local development only. Replace this gate with session checks before network access.
function localEditing(url: URL) {
  return (
    (dev || process.env.STUDIO_LOCAL_EDITING === 'true') &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  )
}

function requireLocalEditor({ request, url }: RequestEvent) {
  if (!localEditing(url) || request.headers.get('origin') !== url.origin) {
    error(403, 'Editing is only available in a local workspace.')
  }
}

export const load: PageServerLoad = async ({ url }) => {
  const [project, live] = await Promise.all([draft(), published()])
  return { project, live, editable: localEditing(url) }
}

export const actions = {
  save: async (event) => {
    requireLocalEditor(event)
    const fields = await event.request.formData()
    let project
    try {
      project = parseGeneral({ name: fields.get('name'), languages: fields.getAll('language') })
    } catch {
      return fail(400, { message: 'Check the project name and language codes.' })
    }
    await saveDraft(draftDirectory, project)
    return { message: 'Draft saved.' }
  },
  publish: async (event) => {
    requireLocalEditor(event)
    const fields = await event.request.formData()
    const project = await draft()
    if (JSON.stringify(project) !== fields.get('reviewed')) {
      return fail(409, {
        message: 'The draft changed. Review the latest version before publishing.'
      })
    }
    await publishGeneral(publishedDirectory, project)
    return { message: 'Published to Spatial Delivery.' }
  }
} satisfies Actions
