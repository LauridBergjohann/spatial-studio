import { fail } from '@sveltejs/kit'
import { review, selection, ReviewError } from '@spatial-studio/core/review'
import { copyMedia, publishRelease, PublicationConflict } from '@spatial-studio/publishing'
import { publishedLibrary } from '@spatial-studio/storage/releases'
import { library, projects, releases, selectedProject } from '#lib/server/project'
import type { Actions, PageServerLoad } from './$types'

async function versions(id: string) {
  const [draft, live] = await Promise.all([library(id), publishedLibrary(releases(), id)])
  return { draft, live }
}
export const load: PageServerLoad = async ({ url }) => {
  const { draft, live } = await versions(selectedProject(url))
  return {
    name: draft.project.name,
    revision: draft.revision,
    releaseId: live?.releaseId ?? null,
    changes: review(draft, live)
  }
}
const conflict = () =>
  fail(409, {
    error: 'The draft or production version changed. Review the current changes and try again.'
  })

export const actions = {
  default: async ({ url, request, locals }) => {
    const id = selectedProject(url),
      actor = locals.user!.id
    const form = await request.formData()
    const action = form.get('intent')
    if (action !== 'publish' && action !== 'discard')
      return fail(400, { error: 'Choose an action.' })
    const discard = action === 'discard'
    const keys = form.getAll('change').map(String)
    const { draft, live } = await versions(id)
    const previous = live?.releaseId ?? null
    if (
      form.get('releaseId') !== (previous ?? '') ||
      Number(form.get('revision')) !== draft.revision
    )
      return conflict()
    let release: string | undefined
    try {
      const next = selection(draft, live, keys, discard)
      if (!discard)
        await copyMedia(
          id,
          next.images,
          live?.images ?? [],
          process.env,
          next.videos,
          live?.videos ?? []
        )
      const ok = await projects().review(id, draft.revision, actor, keys, async () => {
        if (discard) {
          const check = await publishedLibrary(releases(), id)
          if ((check?.releaseId ?? null) !== previous) throw new PublicationConflict()
          return next
        }
        release = await publishRelease(
          releases(),
          id,
          next.project,
          previous,
          next.images,
          next.videos
        )
        return null
      })
      if (!ok) return conflict()
      if (release) await projects().recordPublication(id, draft.revision, actor, release)
    } catch (e) {
      if (release) return { message: 'Published. Studio could not record the author.' }
      if (e instanceof ReviewError) return fail(400, { error: e.message })
      if (e instanceof PublicationConflict) return conflict()
      return fail(503, { error: 'Could not confirm the changes. Refresh before trying again.' })
    }
    return {
      message: discard ? 'Selected draft changes discarded.' : 'Published to Spatial Delivery.'
    }
  }
} satisfies Actions
