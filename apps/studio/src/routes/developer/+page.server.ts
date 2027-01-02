import type { PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ fetch }) => {
  const path = '/api/v1/content/general'
  const response = await fetch(path)
  return { path, status: response.status, body: await response.json() }
}
