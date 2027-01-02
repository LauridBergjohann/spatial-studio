import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseGeneral, type General } from '@spatial-studio/core'

async function readJson(file: string): Promise<unknown> {
  return JSON.parse(await readFile(file, 'utf8'))
}

export async function readDraft(directory: string): Promise<General> {
  try {
    return parseGeneral(await readJson(join(directory, 'general.json')))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { name: 'My website', languages: ['en'] }
    }
    throw error
  }
}

export async function readPublished(directory: string): Promise<General | null> {
  let manifest: unknown
  try {
    manifest = await readJson(join(directory, 'current.json'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
  if (
    !manifest ||
    typeof manifest !== 'object' ||
    !('release' in manifest) ||
    typeof manifest.release !== 'string' ||
    !/^[a-f0-9-]{36}$/.test(manifest.release)
  ) {
    throw new Error('Invalid release manifest.')
  }
  return parseGeneral(await readJson(join(directory, 'releases', manifest.release, 'general.json')))
}
