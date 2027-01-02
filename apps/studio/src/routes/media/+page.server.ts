import { error, fail, redirect } from '@sveltejs/kit'
import { review } from '@spatial-studio/core/review'
import { videoAssets } from '@spatial-studio/core/videos'
import { mediaStore } from '@spatial-studio/storage/media'
import { publishedLibrary } from '@spatial-studio/storage/releases'
import { library, projects, releases, selectedProject } from '#lib/server/project'
import { editImage, InvalidImage } from '#lib/server/image'
import type { Actions, PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ url }) => {
  const id = selectedProject(url)
  const [draft, live] = await Promise.all([library(id), publishedLibrary(releases(), id)])
  const selected = url.searchParams.get('image')
  const image = draft.images.find((i) => i.id === selected)
  if (selected && selected !== 'new' && !image) error(404, 'Image not found.')
  const languages = draft.project.languages
  const lang = url.searchParams.get('lang') ?? ''
  return {
    ...draft,
    selected,
    image,
    language: image && languages.includes(lang) ? lang : languages[0],
    changes: review(draft, live).filter((c) => c.group !== 'General')
  }
}

const conflict = () =>
  fail(409, { message: 'The draft has changed. Reload this page before saving.' })
export const actions = {
  save: async ({ url, request, locals }) => {
    const id = selectedProject(url)
    if (Number(request.headers.get('content-length')) > 32 * 1024 * 1024)
      return fail(413, { message: 'Upload up to 30 MB per save.' })
    const fields = await request.formData()
    const draft = await library(id)
    const previous = draft.images.find((i) => i.id === fields.get('imageId'))
    if (
      Number(fields.get('revision')) !== draft.revision ||
      (!previous && fields.get('imageId') !== 'new')
    )
      return conflict()
    let edit
    try {
      edit = await editImage(fields, draft.project.languages, previous)
    } catch (e) {
      if (e instanceof InvalidImage) return fail(400, { message: e.message })
      throw e
    }
    const { image, pending } = edit
    if (pending.length) {
      const store = mediaStore(process.env)
      try {
        for (const { variant, bytes } of pending)
          await store.object(id, variant.id).put(bytes, variant.mimeType)
      } catch {
        return fail(503, {
          message: 'Could not upload the image to private storage. Please retry.'
        })
      } finally {
        store.close()
      }
    }
    if (!(await projects().changeMedia(id, draft.revision, image.id, image, locals.user!.id)))
      return conflict()
    redirect(
      303,
      '/media?project=' + id + '&image=' + image.id + '&lang=' + fields.get('lang') + '&saved=1'
    )
  },
  remove: async ({ url, request, locals }) => {
    const project = selectedProject(url)
    const fields = await request.formData()
    const draft = await library(project)
    const image = draft.images.find((i) => i.id === fields.get('imageId'))
    if (image && draft.videos.flatMap(videoAssets).some((a) => a.poster?.id === image.id))
      return fail(400, {
        message: 'This image is a video poster. Change the poster before removing it.'
      })
    if (
      !image ||
      draft.revision !== Number(fields.get('revision')) ||
      !(await projects().changeMedia(project, draft.revision, image.id, null, locals.user!.id))
    )
      return conflict()
    redirect(303, '/media?project=' + project)
  }
} satisfies Actions
