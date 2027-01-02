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
        { name: string; languages: string[]; revision: number; images: StudioImage[] }[]
      >`
        SELECT p.name,p.languages,p.revision, coalesce(
          (SELECT jsonb_agg(image ORDER BY image->>'updatedAt' DESC,id)
           FROM studio_images WHERE project_id=p.id),'[]'::jsonb) AS images
        FROM studio_projects p WHERE p.id=${id}`
      return row ? { project: parseGeneral(row), revision: row.revision, images: row.images } : null
    },
    async changeImage(
      project: string,
      revision: number,
      id: string,
      image: StudioImage | null,
      actor: string
    ) {
      return sql.begin(async (tx) => {
        const changed = await tx`UPDATE studio_projects SET revision=revision+1
          WHERE id=${project} AND revision=${revision}`
        if (!changed.count) return false
        if (image) {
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
      promoted: StudioImage[] = []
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
        for (const image of promoted)
          await tx`UPDATE studio_images SET image=${tx.json(image as unknown as postgres.JSONValue)} WHERE project_id=${id} AND id=${image.id}`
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
