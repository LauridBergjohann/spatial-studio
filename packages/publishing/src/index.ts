import { randomUUID } from 'node:crypto'
import { isProjectId, isUuid, parseGeneral, type General } from '@spatial-studio/core'
import type { ReleaseStore } from '@spatial-studio/storage/releases'

export class PublicationConflict extends Error {}

export async function publishGeneral(
  sql: ReleaseStore,
  id: string,
  draft: General,
  previous: string | null
) {
  if (!isProjectId(id) || (previous !== null && !isUuid(previous)))
    throw new Error('Invalid project or release.')
  const release = randomUUID()
  const data = parseGeneral(draft)
  await sql.begin(async (tx) => {
    await tx`INSERT INTO delivery.releases (project_id, id, general)
      VALUES (${id}, ${release}, ${tx.json({ ...data })})`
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
