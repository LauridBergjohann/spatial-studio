import { fail, redirect } from '@sveltejs/kit'
import { imageChanges, promoteLanguage } from '@spatial-studio/core/images'
import { parseGeneral } from '@spatial-studio/core'
import { PublicationConflict, publishGeneral, copyImages } from '@spatial-studio/publishing'
import { publishedLibrary } from '@spatial-studio/storage/releases'
import { library, projects, releases, selectedProject } from '#lib/server/project'
import type { Actions, PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ url }) => {
  const id = selectedProject(url)
  const { project, revision, images } = await library(id)
  const live = await publishedLibrary(releases(), id)
  return {
    project,
    revision,
    changes: imageChanges(images, live?.images ?? []),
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
    const current = await library(id)
    const primary = current.project.languages[0]
    const images = current.images.map((i) => promoteLanguage(i, primary, project.languages[0]))
    const promoted = images.filter((image, i) => image !== current.images[i])
    if (
      images.some((i) =>
        Object.keys(i.localizations).some((tag) => !project.languages.includes(tag))
      )
    )
      return fail(400, { message: 'Clear image translations in this language before removing it.' })
    if (
      !(await projects().save(
        id,
        Number(fields.get('revision')),
        project,
        locals.user!.id,
        promoted
      ))
    )
      return conflict()
    return { message: 'Draft saved.' }
  },
  publish: async ({ url, request, locals }) => {
    const id = selectedProject(url)
    const fields = await request.formData()
    const { project, revision, images } = await library(id)
    if (Number(fields.get('revision')) !== revision) return conflict()
    const reviewed = fields.get('releaseId')
    const live = await publishedLibrary(releases(), id)
    if (reviewed !== (live?.releaseId ?? '')) return conflict()
    let releaseId
    try {
      await copyImages(id, images, live?.images ?? [], process.env)
      releaseId = await publishGeneral(releases(), id, project, live?.releaseId ?? null, images)
    } catch (error) {
      if (error instanceof PublicationConflict) return conflict()
      return fail(503, {
        message: 'Could not confirm publication. Refresh to check the release before retrying.'
      })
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
