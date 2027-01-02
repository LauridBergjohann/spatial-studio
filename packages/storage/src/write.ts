import { randomUUID } from 'node:crypto'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseGeneral, type General } from '@spatial-studio/core'

export async function writeJson(directory: string, file: string, data: unknown) {
  await mkdir(directory, { recursive: true })
  const temporary = join(directory, `.${randomUUID()}.tmp`)
  try {
    await writeFile(temporary, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
    await rename(temporary, join(directory, file))
  } finally {
    await rm(temporary, { force: true })
  }
}

export function saveDraft(directory: string, data: General) {
  return writeJson(directory, 'general.json', parseGeneral(data))
}
