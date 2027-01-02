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
    async create(input: General) {
      const { name, languages } = parseGeneral(input)
      const [row] = await sql<{ id: string }[]>`
        INSERT INTO studio_projects (name, languages)
        VALUES (${name}, ${sql.json(languages)}) RETURNING id`
      return row.id
    },
    async save(id: string, revision: number, input: General) {
      const { name, languages } = parseGeneral(input)
      const result = await sql`
        UPDATE studio_projects SET name = ${name}, languages = ${sql.json(languages)},
          revision = revision + 1
        WHERE id = ${id} AND revision = ${revision}`
      return result.count === 1
    },
    close: () => sql.end()
  }
}
