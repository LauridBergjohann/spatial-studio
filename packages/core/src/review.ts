import { trackAssets, type StudioAudio } from './tracks.ts'
import type { General } from './index.ts'
import type { StudioImage } from './images.ts'
import { videoAssets, type StudioVideo } from './videos.ts'

export type Snapshot = {
  project: General
  images: StudioImage[]
  videos: StudioVideo[]
  audio: StudioAudio[]
}
type Field = { path: string; before?: string; after?: string }
type Change = {
  key: string
  group: 'General' | 'Image' | 'Video' | 'Audio'
  name: string
  kind: 'Added' | 'Removed' | 'Changed'
  fields: Field[]
}

function differences(before: unknown, after: unknown, path = ''): Field[] {
  if (before === after) return []
  const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object'
  if ((obj(before) || before === undefined) && (obj(after) || after === undefined)) {
    const a = obj(before) ? before : {},
      b = obj(after) ? after : {}
    const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
      (k) => !['createdAt', 'updatedAt'].includes(k)
    )
    if (fields.length)
      return fields.flatMap((k) =>
        differences(a[k], b[k], path + (path ? ' / ' : '') + (/^\d+$/.test(k) ? Number(k) + 1 : k))
      )
    if (obj(before) && obj(after)) return []
  }
  const display = (v: unknown) => (typeof v === 'string' && v !== '' ? v : JSON.stringify(v))
  return [{ path, before: display(before), after: display(after) }]
}

export function review(draft: Snapshot, live: Snapshot | null): Change[] {
  const changes: Change[] = []
  const fields = differences(live?.project, draft.project)
  if (fields.length)
    changes.push({
      key: 'general',
      name: 'Project settings',
      group: 'General',
      kind: live ? 'Changed' : 'Added',
      fields
    })
  const old = new Map(
    [...(live?.images ?? []), ...(live?.videos ?? []), ...(live?.audio ?? [])].map((item) => [
      item.id,
      item
    ])
  )
  for (const media of [...draft.images, ...draft.videos, ...draft.audio]) {
    const previous = old.get(media.id)
    const fields = differences(previous, media)
    if (fields.length)
      changes.push({
        key: media.id,
        name: media.name,
        group: media.type === 'image' ? 'Image' : media.type === 'audio' ? 'Audio' : 'Video',
        kind: previous ? 'Changed' : 'Added',
        fields
      })
    old.delete(media.id)
  }
  for (const media of old.values())
    changes.push({
      key: media.id,
      name: media.name,
      group: media.type === 'image' ? 'Image' : media.type === 'audio' ? 'Audio' : 'Video',
      kind: 'Removed',
      fields: differences(media, undefined)
    })
  return changes
}

export class ReviewError extends Error {}
export function selection(
  draft: Snapshot,
  live: Snapshot | null,
  keys: string[],
  discard: boolean
): Snapshot {
  const changes = review(draft, live)
  const chosen = new Set(keys)
  if (!chosen.size || keys.some((k) => !changes.some((c) => c.key === k)))
    throw new ReviewError('Select current changes and try again.')
  if (!live && chosen.has('general') === discard)
    throw new ReviewError(
      'Include project settings in the first publication. They have no published version to restore yet.'
    )
  const useDraft = (key: string) => chosen.has(key) !== discard
  const project = useDraft('general') ? draft.project : live!.project
  const combine = <T extends { id: string }>(current: T[], published: T[] = []) =>
    [...current.filter((x) => useDraft(x.id)), ...published.filter((x) => !useDraft(x.id))].sort(
      (a, b) => a.id.localeCompare(b.id)
    )
  const images = combine(draft.images, live?.images)
  const audio = combine(draft.audio, live?.audio)
  const videos = combine(draft.videos, live?.videos)
  if (
    live &&
    live.project.languages[0] !== draft.project.languages[0] &&
    changes.some((c) => useDraft(c.key) !== useDraft('general'))
  )
    throw new ReviewError('Review the language switch together with all media changes.')
  const translated = [...images, ...videos, ...audio].flatMap((item) =>
    Object.keys(item.localizations)
  )
  const assets = [...videos.flatMap(videoAssets), ...audio.flatMap((a) => trackAssets(a))]
  translated.push(
    ...assets.flatMap((a) => a.chapters.flatMap((c) => Object.keys(c.translations ?? {})))
  )
  if (translated.some((tag) => !project.languages.includes(tag)))
    throw new ReviewError(
      'Include the associated language and translation changes in your selection.'
    )
  for (const video of videos)
    for (const asset of videoAssets(video)) {
      if (asset.poster && !images.some((i) => i.id === asset.poster!.id))
        throw new ReviewError(
          'Include the poster change for “' + video.name + '” or change the poster first.'
        )
    }
  return { project, images, videos, audio }
}
