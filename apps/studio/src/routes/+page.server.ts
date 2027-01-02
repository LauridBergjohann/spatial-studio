import { fail, redirect } from '@sveltejs/kit'
import { parseGeneral } from '@spatial-studio/core'
import { PublicationConflict, publishGeneral } from '@spatial-studio/publishing'
import { readPublished } from '@spatial-studio/storage/releases'
import { draft, projects, releases, selectedProject } from '#lib/server/project'
import type { Actions, PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ url }) => {
  const id = selectedProject(url)
  const record = await draft(id)
  const live = await readPublished(releases(), id)
  return {
    ...record,
    latest: await projects().latestChange(id),
    live: live?.project ?? null,
    releaseId: live?.releaseId ?? null
  }
}

const conflict = () =>
  fail(409, { message: 'This project changed. Review the latest draft and release.' })

export const actions = {
  create: async ({ request, locals }) => {
    const fields = await request.formData()
    let project
    try {
      project = parseGeneral({ name: fields.get('name'), languages: ['en'] })
    } catch {
      return fail(400, { message: 'Choose a name for your new project.' })
    }
    const id = await projects().create(project, locals.user!.id)
    redirect(303, '/?project=' + id)
  },
  save: async ({ url, request, locals }) => {
    const id = selectedProject(url)
    const fields = await request.formData()
    let project
    try {
      project = parseGeneral({ name: fields.get('name'), languages: fields.getAll('language') })
    } catch {
      return fail(400, { message: 'Check the project name and language codes.' })
    }
    if (!(await projects().save(id, Number(fields.get('revision')), project, locals.user!.id)))
      return conflict()
    return { message: 'Draft saved.' }
  },
  publish: async ({ url, request, locals }) => {
    const id = selectedProject(url)
    const fields = await request.formData()
    const { project, revision } = await draft(id)
    if (Number(fields.get('revision')) !== revision) return conflict()
    const reviewed = fields.get('releaseId')
    const live = await readPublished(releases(), id)
    if (reviewed !== (live?.releaseId ?? '')) return conflict()
    let releaseId
    try {
      releaseId = await publishGeneral(releases(), id, project, live?.releaseId ?? null)
    } catch (error) {
      if (error instanceof PublicationConflict) return conflict()
      throw error
    }
    // The Delivery transaction has already committed. Never report a failed release here.
    try {
      await projects().recordPublication(id, revision, locals.user!.id, releaseId)
    } catch {
      return { message: 'Published, but Studio could not record the author.' }
    }
    return { message: 'Published to Spatial Delivery.' }
  }
} satisfies Actions
