import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { parseGeneral, type General } from '@spatial-studio/core'
import { writeJson } from '@spatial-studio/storage/write'

/** Prepare an immutable release before replacing the one shared pointer. */
export async function publishGeneral(directory: string, draft: General) {
  const release = randomUUID()
  const target = join(directory, 'releases', release)
  await writeJson(target, 'general.json', parseGeneral(draft))
  await writeJson(directory, 'current.json', { release })
  return release
}
