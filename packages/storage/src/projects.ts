import type { StudioVideo } from '@spatial-studio/core/videos'
import type { Snapshot } from '@spatial-studio/core/review'
import type { StudioImage } from '@spatial-studio/core/images'
import postgres from 'postgres'
import { parseGeneral, type General } from '@spatial-studio/core'

export function projectStore(url: string | undefined) {
  if (!url) throw new Error('DATABASE_URL is required for Studio.')
  const sql = postgres(url, { max: 4, idle_timeout: 10, connect_timeout: 8, prepare: false })
  return {
    list() {
      return sql<{ id: string; name: string }[]>`
        SELECT id, name FROM studio_projects ORDER BY created_at, id`
    },
    async read(id: string) {
      const [row] = await sql<(General & { revision: number })[]>`
        SELECT name, languages, revision FROM studio_projects WHERE id = ${id}`
      return row ? { project: parseGeneral(row), revision: row.revision } : null
    },
    async library(id: string) {
      const [row] = await sql<
        {
          name: string
          languages: string[]
          revision: number
          images: StudioImage[]
          videos: StudioVideo[]
        }[]
      >`
        SELECT p.name,p.languages,p.revision, coalesce(
          (SELECT jsonb_agg(image ORDER BY image->>'updatedAt' DESC,id)
           FROM studio_images WHERE project_id=p.id),'[]'::jsonb) AS images,coalesce(
          (SELECT jsonb_agg(video ORDER BY video->>'updatedAt' DESC,id)
           FROM studio_videos WHERE project_id=p.id),'[]'::jsonb) AS videos
        FROM studio_projects p WHERE p.id=${id}`
      return row
        ? {
            project: parseGeneral(row),
            revision: row.revision,
            images: row.images,
            videos: row.videos
          }
        : null
    },
    async changeMedia(
      project: string,
      revision: number,
      id: string,
      image: StudioImage | StudioVideo | null,
      actor: string,
      type: 'image' | 'video' = image?.type ?? 'image'
    ) {
      return sql.begin(async (tx) => {
        const changed = await tx`UPDATE studio_projects SET revision=revision+1
          WHERE id=${project} AND revision=${revision}`
        if (!changed.count) return false
        if (type === 'video') {
          if (image)
            await tx`INSERT INTO studio_videos(project_id,id,video)
          VALUES(${project},${id},${tx.json(image as unknown as postgres.JSONValue)})
          ON CONFLICT(project_id,id) DO UPDATE SET video=EXCLUDED.video`
          else await tx`DELETE FROM studio_videos WHERE project_id=${project} AND id=${id}`
        } else if (image) {
          await tx`INSERT INTO studio_images(project_id,id,image)
            VALUES(${project},${id},${tx.json(image as unknown as postgres.JSONValue)})
            ON CONFLICT(project_id,id) DO UPDATE SET image=EXCLUDED.image`
        } else {
          await tx`DELETE FROM studio_images WHERE project_id=${project} AND id=${id}`
        }
        await tx`INSERT INTO studio_changes(project_id,revision,actor,kind)
          VALUES(${project},${revision + 1},${actor},'saved')`
        return true
      })
    },
    async create(input: General, actor: string) {
      const { name, languages } = parseGeneral(input)
      const [row] = await sql<{ id: string }[]>`
        WITH created AS (
          INSERT INTO studio_projects (name, languages)
          VALUES (${name}, ${sql.json(languages)}) RETURNING id,revision
        )
        INSERT INTO studio_changes (project_id,revision,actor,kind)
          SELECT id,revision,${actor},'created' FROM created RETURNING project_id AS id`
      return row.id
    },
    async save(
      id: string,
      revision: number,
      input: General,
      actor: string,
      promoted: StudioImage[] = [],
      promotedVideos: StudioVideo[] = []
    ) {
      const { name, languages } = parseGeneral(input)
      return sql.begin(async (tx) => {
        const result = await tx`
        WITH saved AS (
          UPDATE studio_projects SET name = ${name}, languages = ${sql.json(languages)},
          revision = revision + 1
          WHERE id = ${id} AND revision = ${revision} RETURNING id, revision
        )
        INSERT INTO studio_changes (project_id,revision,actor,kind)
          SELECT id,revision,${actor},'saved' FROM saved`
        if (!result.count) return false
        for (const video of promotedVideos)
          await tx`UPDATE studio_videos SET video=${tx.json(video as unknown as postgres.JSONValue)} WHERE project_id=${id} AND id=${video.id}`
        for (const image of promoted)
          await tx`UPDATE studio_images SET image=${tx.json(image as unknown as postgres.JSONValue)} WHERE project_id=${id} AND id=${image.id}`
        return true
      })
    },
    // Serialize the short activation or restore step against all Studio writes.
    async review(
      id: string,
      revision: number,
      actor: string,
      keys: string[],
      apply: () => Promise<Snapshot | null>
    ) {
      return sql.begin(async (tx) => {
        const locked =
          await tx`SELECT id FROM studio_projects WHERE id=${id} AND revision=${revision} FOR UPDATE`
        if (!locked.count) return false
        const restore = await apply()
        if (!restore) return true
        await tx`UPDATE studio_projects SET name=${restore.project.name},languages=${tx.json(restore.project.languages)},revision=revision+1 WHERE id=${id}`
        const ids = keys.filter((k) => k !== 'general')
        if (ids.length) {
          await tx`DELETE FROM studio_images WHERE project_id=${id} AND id IN ${tx(ids)}`
          await tx`INSERT INTO studio_images(project_id,id,image)
        SELECT ${id},(item->>'id')::uuid,item FROM jsonb_array_elements(${tx.json(restore.images.filter((i) => ids.includes(i.id)) as unknown as postgres.JSONValue)}::jsonb) item`
          await tx`DELETE FROM studio_videos WHERE project_id=${id} AND id IN ${tx(ids)}`
          await tx`INSERT INTO studio_videos(project_id,id,video)
        SELECT ${id},(item->>'id')::uuid,item FROM jsonb_array_elements(${tx.json(restore.videos.filter((v) => ids.includes(v.id)) as unknown as postgres.JSONValue)}::jsonb) item`
        }
        await tx`INSERT INTO studio_changes(project_id,revision,actor,kind) VALUES(${id},${revision + 1},${actor},'saved')`
        return true
      })
    },
    async recordPublication(id: string, revision: number, actor: string, releaseId: string) {
      await sql`INSERT INTO studio_changes (project_id,revision,actor,kind,release_id)
        VALUES (${id},${revision},${actor},'published',${releaseId})`
    },
    async latestChange(id: string) {
      const [row] = await sql<{ name: string; kind: string; revision: number }[]>`
        SELECT u.name,c.kind,c.revision FROM studio_changes c JOIN studio_users u ON u.id=c.actor
        WHERE c.project_id=${id} ORDER BY c.changed_at DESC LIMIT 1`
      return row ?? null
    },
    close: () => sql.end()
  }
}
