import { videoFiles, type StudioVideo } from '@spatial-studio/core/videos'
import { variants, type StudioImage } from '@spatial-studio/core/images'
import { mediaStore } from '@spatial-studio/storage/media'
import type postgres from 'postgres'
import { randomUUID } from 'node:crypto'
import { isProjectId, isUuid, parseGeneral, type General } from '@spatial-studio/core'
import type { ReleaseStore } from '@spatial-studio/storage/releases'

export class PublicationConflict extends Error {}

// Object IDs are immutable. Copy new bytes before switching the public release.
export async function copyMedia(
  project: string,
  images: StudioImage[],
  live: StudioImage[],
  env: NodeJS.ProcessEnv,
  videos: StudioVideo[] = [],
  publishedVideos: StudioVideo[] = []
) {
  const existing = new Set(
    [...live.flatMap(variants), ...publishedVideos.flatMap(videoFiles)].map((v) => v.id)
  )
  const added = [...images.flatMap(variants), ...videos.flatMap(videoFiles)].filter(
    (v) => !existing.has(v.id)
  )
  if (!added.length) return
  const originals = mediaStore(env)
  const published = mediaStore(env, 'PUBLISH_S3')
  try {
    if (originals.endpoint === published.endpoint && originals.bucket === published.bucket)
      throw Error('Use separate storage for originals.')
    for (const file of added) {
      const obj = await originals.object(project, file.id).get()
      const bytes = await obj.Body!.transformToByteArray()
      if (bytes.length !== file.size) throw Error('Media size mismatch.')
      await published.object(project, file.id).put(bytes, file.mimeType)
    }
  } finally {
    originals.close()
    published.close()
  }
}

export async function publishRelease(
  sql: ReleaseStore,
  id: string,
  draft: General,
  previous: string | null,
  images: StudioImage[] = [],
  videos: StudioVideo[] = []
) {
  if (!isProjectId(id) || (previous !== null && !isUuid(previous)))
    throw new Error('Invalid project or release.')
  const release = randomUUID()
  const data = parseGeneral(draft)
  await sql.begin(async (tx) => {
    await tx`INSERT INTO delivery.releases (project_id, id, general,images,videos)
      VALUES (${id}, ${release}, ${tx.json({ ...data })},${tx.json(images as unknown as postgres.JSONValue)},${tx.json(videos as unknown as postgres.JSONValue)})`
    // Switch only the reviewed version. A conflict rolls back the snapshot too.
    const changed =
      previous === null
        ? await tx`INSERT INTO delivery.live (project_id, release_id)
          VALUES (${id}, ${release}) ON CONFLICT (project_id) DO NOTHING`
        : await tx`UPDATE delivery.live SET release_id = ${release}
          WHERE project_id = ${id} AND release_id = ${previous}`
    if (changed.count !== 1) throw new PublicationConflict()
  })
  return release
}
