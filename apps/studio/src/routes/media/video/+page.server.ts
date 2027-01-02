import { error, fail, redirect } from '@sveltejs/kit'
import { mediaStore } from '@spatial-studio/storage/media'
import { library, projects, selectedProject } from '#lib/server/project'
import { editVideo, InvalidVideo } from '#lib/server/video'
import type { Actions, PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ url }) => {
  const { project, images, videos, revision } = await library(selectedProject(url))
  const id = url.searchParams.get('id')
  const video = videos.find((v) => v.id === id)
  if (id && !video) error(404, 'Video not found.')
  const lang = url.searchParams.get('lang') ?? ''
  return {
    video,
    revision,
    images,
    languages: project.languages,
    language: video && project.languages.includes(lang) ? lang : project.languages[0]
  }
}

const conflict = () =>
  fail(409, { message: 'The draft has changed. Reload this page before saving.' })
export const actions = {
  save: async ({ url, request, locals }) => {
    const project = selectedProject(url)
    if (Number(request.headers.get('content-length')) > 130 * 1024 * 1024)
      return fail(413, { message: 'Upload up to 128 MB per save.' })
    const fields = await request.formData()
    const draft = await library(project)
    const previous = draft.videos.find((v) => v.id === fields.get('videoId'))
    if (
      Number(fields.get('revision')) !== draft.revision ||
      (!previous && fields.get('videoId') !== 'new')
    )
      return conflict()
    let edit
    try {
      edit = await editVideo(fields, draft.project.languages, draft.images, previous)
    } catch (e) {
      if (e instanceof InvalidVideo) return fail(400, { message: e.message })
      throw e
    }
    const { video, pending } = edit
    if (pending.length) {
      const store = mediaStore(process.env)
      try {
        for (const { variant, file } of pending)
          await store
            .object(project, variant.id)
            .put(new Uint8Array(await file.arrayBuffer()), variant.mimeType)
      } catch {
        return fail(503, {
          message: 'Could not upload the video to private storage. Please retry.'
        })
      } finally {
        store.close()
      }
    }
    if (!(await projects().changeMedia(project, draft.revision, video.id, video, locals.user!.id)))
      return conflict()
    redirect(
      303,
      '/media/video?project=' +
        project +
        '&id=' +
        video.id +
        '&lang=' +
        fields.get('lang') +
        '&saved=1'
    )
  },
  remove: async ({ url, request, locals }) => {
    const project = selectedProject(url),
      fields = await request.formData(),
      draft = await library(project)
    const video = draft.videos.find((v) => v.id === fields.get('videoId'))
    if (
      !video ||
      draft.revision !== Number(fields.get('revision')) ||
      !(await projects().changeMedia(
        project,
        draft.revision,
        video.id,
        null,
        locals.user!.id,
        'video'
      ))
    )
      return conflict()
    redirect(303, '/media?project=' + project + '&type=video')
  }
} satisfies Actions
