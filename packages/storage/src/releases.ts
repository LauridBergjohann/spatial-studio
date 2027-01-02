import type { StudioAudio } from '@spatial-studio/core/tracks'
import type { StudioVideo } from '@spatial-studio/core/videos'
import type { StudioImage } from '@spatial-studio/core/images'
import postgres from 'postgres'
import { isProjectId, parseGeneral } from '@spatial-studio/core'

export function releaseStore(url: string | undefined) {
  if (!url) throw new Error('Missing Delivery database configuration.')
  return postgres(url, { max: 4, idle_timeout: 10, connect_timeout: 12, prepare: false })
}

export type ReleaseStore = ReturnType<typeof releaseStore>

export async function publishedLibrary(sql: ReleaseStore, id: string) {
  if (!isProjectId(id)) throw new Error('Invalid project ID.')
  const [row] = await sql<
    {
      id: string
      general: unknown
      images: StudioImage[]
      videos: StudioVideo[]
      audio: StudioAudio[]
    }[]
  >`
 SELECT id,general,images,videos,audio FROM delivery.current_media WHERE project_id=${id}`
  return row
    ? {
        project: parseGeneral(row.general),
        images: row.images,
        videos: row.videos,
        audio: row.audio,
        releaseId: row.id
      }
    : null
}

export async function readPublished(sql: ReleaseStore, id: string) {
  if (!isProjectId(id)) throw new Error('Invalid project ID.')
  const [row] = await sql<{ id: string; general: unknown }[]>`
    SELECT id, general FROM delivery.current_general WHERE project_id = ${id}`
  return row ? { project: parseGeneral(row.general), releaseId: row.id } : null
}
