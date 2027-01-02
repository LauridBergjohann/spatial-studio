import { error, fail, redirect } from '@sveltejs/kit'
import { mediaStore } from '@spatial-studio/storage/media'
import { library, projects, selectedProject } from '#lib/server/project'
import { editAudio } from '#lib/server/audio'
import { InvalidTrack } from '#lib/server/track'
import { editVideo } from '#lib/server/video'
import type { Actions, PageServerLoad } from './$types'

function mediaKind(value: string) {
  if (value !== 'audio' && value !== 'video') error(404, 'Unknown media type.')
  return value
}
export const load: PageServerLoad = async ({ url, params }) => {
  const kind = mediaKind(params.kind)
  const { project, images, videos, audio, revision } = await library(selectedProject(url))
  const id = url.searchParams.get('id')
  const item = (kind === 'audio' ? audio : videos).find((v) => v.id === id)
  if (id && !item) error(404, 'Media item not found.')
  const lang = url.searchParams.get('lang') ?? ''
  return {
    item,
    kind,
    revision,
    images: kind === 'audio' ? [] : images,
    languages: project.languages,
    language: item && project.languages.includes(lang) ? lang : project.languages[0]
  }
}

const conflict = () =>
  fail(409, { message: 'The draft has changed. Reload this page before saving.' })
export const actions = {
  save: async ({ url, request, locals, params }) => {
    const kind = mediaKind(params.kind)
    const project = selectedProject(url)
    if (Number(request.headers.get('content-length')) > 130 * 1024 * 1024)
      return fail(413, { message: 'Upload up to 128 MB per save.' })
    const fields = await request.formData()
    const draft = await library(project)
    const id = fields.get('mediaId')
    const audio = kind === 'audio' ? draft.audio.find((a) => a.id === id) : undefined
    const video = kind === 'video' ? draft.videos.find((v) => v.id === id) : undefined
    if (Number(fields.get('revision')) !== draft.revision || (!video && !audio && id !== 'new'))
      return conflict()
    let edit
    try {
      edit =
        kind === 'audio'
          ? await editAudio(fields, draft.project.languages, audio)
          : await editVideo(fields, draft.project.languages, draft.images, video)
    } catch (e) {
      if (e instanceof InvalidTrack) return fail(400, { message: e.message })
      throw e
    }
    const { pending } = edit
    const item = 'audio' in edit ? edit.audio : edit.video
    if (pending.length) {
      const store = mediaStore(process.env)
      try {
        for (const { variant, file } of pending)
          await store
            .object(project, variant.id)
            .put(new Uint8Array(await file.arrayBuffer()), variant.mimeType)
      } catch {
        return fail(503, {
          message: 'Could not upload the file to private storage. Please retry.'
        })
      } finally {
        store.close()
      }
    }
    if (!(await projects().changeMedia(project, draft.revision, item.id, item, locals.user!.id)))
      return conflict()
    redirect(
      303,
      '/media/' +
        kind +
        '?project=' +
        project +
        '&id=' +
        item.id +
        '&lang=' +
        fields.get('lang') +
        '&saved=1'
    )
  },
  remove: async ({ url, request, locals, params }) => {
    const kind = mediaKind(params.kind)
    const project = selectedProject(url),
      fields = await request.formData(),
      draft = await library(project)
    const item = (kind === 'audio' ? draft.audio : draft.videos).find(
      (v) => v.id === fields.get('mediaId')
    )
    if (
      !item ||
      draft.revision !== Number(fields.get('revision')) ||
      !(await projects().changeMedia(project, draft.revision, item.id, null, locals.user!.id, kind))
    )
      return conflict()
    redirect(303, '/media?project=' + project + '&type=' + kind)
  }
} satisfies Actions
