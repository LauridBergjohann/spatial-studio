import { fail, redirect } from '@sveltejs/kit'
import { promoteTrack, trackAssets } from '@spatial-studio/core/tracks'
import { promoteLanguage } from '@spatial-studio/core/images'
import { promoteVideo, videoAssets } from '@spatial-studio/core/videos'
import { review } from '@spatial-studio/core/review'
import { parseGeneral } from '@spatial-studio/core'
import { publishedLibrary } from '@spatial-studio/storage/releases'
import { library, projects, releases, selectedProject } from '#lib/server/project'
import type { Actions, PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ url }) => {
  const id = selectedProject(url)
  const draft = await library(id)
  const { project, revision } = draft
  const live = await publishedLibrary(releases(), id)
  return {
    project,
    revision,
    pending: review(draft, live).length,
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
    if (Number(fields.get('revision')) !== current.revision) return conflict()
    const primary = current.project.languages[0]
    const videos = current.videos.map((v) => promoteVideo(v, primary, project.languages[0]))
    const audio = current.audio.map((a) => promoteTrack(a, primary, project.languages[0]))
    const promotedAudio = audio.filter((a, i) => a !== current.audio[i])
    const promotedVideos = videos.filter((v, i) => v !== current.videos[i])
    if (
      [...videos.flatMap(videoAssets), ...audio.flatMap((a) => trackAssets(a))].some((a) =>
        a.chapters.some((c) =>
          Object.keys(c.translations ?? {}).some((lang) => !project.languages.includes(lang))
        )
      )
    )
      return fail(400, { message: 'Clear chapter translations before removing their language.' })
    const images = current.images.map((i) => promoteLanguage(i, primary, project.languages[0]))
    const promoted = images.filter((image, i) => image !== current.images[i])
    if (
      [...images, ...videos, ...audio].some((i) =>
        Object.keys(i.localizations).some((tag) => !project.languages.includes(tag))
      )
    )
      return fail(400, { message: 'Clear media translations in this language before removing it.' })
    if (
      !(await projects().save(
        id,
        Number(fields.get('revision')),
        project,
        locals.user!.id,
        promoted,
        promotedVideos,
        promotedAudio
      ))
    )
      return conflict()
    return { message: 'Draft saved.' }
  }
} satisfies Actions
