import { error } from '@sveltejs/kit'
import { isProjectId } from '@spatial-studio/core'
import { projectStore } from '@spatial-studio/storage/projects'
import { releaseStore } from '@spatial-studio/storage/releases'

let database: ReturnType<typeof projectStore> | undefined
let publicationDatabase: ReturnType<typeof releaseStore> | undefined

export const projects = () => (database ??= projectStore(process.env.DATABASE_URL))
export const releases = () =>
  (publicationDatabase ??= releaseStore(process.env.PUBLISH_DATABASE_URL))

export function selectedProject(url: URL) {
  const id = url.searchParams.get('project') ?? 'default'
  if (!isProjectId(id)) error(404, 'Project not found.')
  return id
}

export async function library(id: string) {
  const record = await projects().library(id)
  if (!record) error(404, 'Project not found.')
  return record
}

export async function draft(id: string) {
  const record = await projects().read(id)
  if (!record) error(404, 'Project not found.')
  return record
}
