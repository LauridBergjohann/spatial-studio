import { mediaPath, generalPath, openApiPath } from '@spatial-studio/content-api/openapi'

function origin(value: unknown, internal = false) {
  if (typeof value !== 'string') return null
  const url = URL.parse(value)
  if (!url || url.username || url.password || url.pathname !== '/' || url.search || url.hash)
    return null
  if (url.protocol === 'https:') return url.origin
  if (
    url.protocol === 'http:' &&
    (internal || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  )
    return url.origin
  return null
}

// Only deployment configuration can supply an outbound host. A browser can
// choose a project and operation, never a URL, a method or credentials.
export function deliveryTarget(project: string, env: NodeJS.ProcessEnv, local: boolean) {
  let origins
  try {
    origins = JSON.parse(
      env.DELIVERY_ORIGINS ?? (local ? '{"default":"http://127.0.0.1:5174"}' : '{}')
    )
  } catch {
    return null
  }
  const publicOrigin = origin(origins?.[project])
  if (!publicOrigin) return null
  const serverOrigin =
    project === 'default' && env.DELIVERY_INTERNAL_ORIGIN
      ? origin(env.DELIVERY_INTERNAL_ORIGIN, true)
      : publicOrigin
  return serverOrigin ? { publicOrigin, serverOrigin } : null
}

export async function inspectContent(
  project: string,
  url: URL,
  studioFetch: typeof fetch,
  delivery: ReturnType<typeof deliveryTarget>,
  deliveryFetch: typeof fetch = globalThis.fetch
) {
  const production = url.searchParams.get('environment') === 'production'
  const schema = url.searchParams.get('request') === 'openapi'
  const media = url.searchParams.get('request') === 'media'
  const params = new URLSearchParams()
  if (!production) params.set('project', project)
  if (media)
    for (const key of ['lang', 'search', 'tag', 'limit', 'offset', 'type', 'expand']) {
      const value = url.searchParams.get(key)
      if (value) params.set(key, value)
    }
  const mediaId = url.searchParams.get('id') ?? url.searchParams.get('image') ?? ''
  const item = media && /^[a-f0-9-]{36}$/.test(mediaId) ? '/' + mediaId : ''
  const path = schema
    ? openApiPath
    : (media ? mediaPath + item : generalPath) + (params.size ? '?' + params : '')
  const base = production ? delivery?.publicOrigin : url.origin
  const context = {
    production,
    schema,
    media,
    operation: schema ? 'openapi' : media ? 'media' : 'general',
    mediaId,
    mediaType: params.get('type') ?? '',
    expand: params.get('expand') ?? '',
    lang: params.get('lang') ?? '',
    search: params.get('search') ?? '',
    path,
    requestUrl: base ? base + path : null,
    studioSpec: url.origin + openApiPath,
    deliverySpec: delivery ? delivery.publicOrigin + openApiPath : null
  }
  if (production && !delivery) return { ...context, result: null }
  const start = performance.now()
  const elapsed = () => Math.round(performance.now() - start)
  try {
    const headers = { Accept: 'application/json' }
    // SvelteKit's same-origin fetch passes the user's session to Studio.
    // Use a clean request for Delivery, even if it runs on the same host.
    const response =
      production && delivery
        ? await deliveryFetch(delivery.serverOrigin + path, {
            headers,
            credentials: 'omit',
            redirect: 'error',
            signal: AbortSignal.timeout(12000)
          })
        : await studioFetch(path, { headers })
    const type = response.headers.get('content-type')?.split(';')[0]
    const body = type === 'application/json' ? await response.json() : null
    if (
      production &&
      !schema &&
      [200, 404].includes(response.status) &&
      response.headers.get('x-spatial-project') !== project
    ) {
      return {
        ...context,
        result: {
          error:
            'Delivery did not confirm the selected project. Check its project ID and API version.'
        }
      }
    }
    return {
      ...context,
      result: {
        status: response.status,
        ms: elapsed(),
        type,
        release: production ? response.headers.get('x-spatial-release') : null,
        json: JSON.stringify(body ?? { error: 'Expected a JSON response.' }, null, 2)
      }
    }
  } catch {
    return {
      ...context,
      result: {
        error: production
          ? 'Could not reach the Delivery API or read its response. Check the deployment and retry.'
          : 'Could not read the Studio API response. Try again.'
      }
    }
  }
}
