import { imagePaths, imageSchemas } from './image-schema.ts'
export const mediaPath = '/api/v1/content/media'
export const generalPath = '/api/v1/content/general'
export const openApiPath = '/api/v1/content/openapi.json'

const json = (schema: Record<string, unknown>) => ({ 'application/json': { schema } })
const missing = { type: 'object', properties: { error: { type: 'string' } }, required: ['error'] }

export function contentSpec(environment: 'authoring' | 'production', secure = false) {
  const studio = environment === 'authoring'
  const title = studio ? 'Spatial Studio Content API' : 'Spatial Delivery Content API'
  const project = {
    name: 'project',
    in: 'query',
    description: 'Studio project ID. Omit for the default project.',
    schema: {
      type: 'string',
      default: 'default',
      pattern: '^(default|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$'
    }
  }
  const securitySchemes = studio
    ? {
        studioSession: {
          type: 'apiKey',
          in: 'cookie',
          name: (secure ? '__Secure-' : '') + 'spatial-studio.session_token'
        }
      }
    : {}
  const headers = studio
    ? {}
    : {
        'X-Spatial-Project': { description: 'Assigned project ID', schema: { type: 'string' } },
        'X-Spatial-Release': {
          description: 'Current release ID',
          schema: { type: 'string', format: 'uuid' }
        }
      }
  return {
    openapi: '3.1.1',
    info: {
      title,
      version: '1.0.0',
      description: studio
        ? 'Read saved drafts with an active Studio session.'
        : 'Read the latest publication for the project assigned to this Delivery instance. Query parameters cannot change the project.'
    },
    servers: [{ url: '/' }],
    security: studio ? [{ studioSession: [] }] : [],
    paths: {
      ...imagePaths(mediaPath, studio ? [project] : [], headers),
      [generalPath]: {
        get: {
          operationId: 'getGeneral',
          summary: 'General settings',
          parameters: studio ? [project] : [],
          responses: {
            '200': {
              description: studio ? 'Saved draft' : 'Published settings',
              headers,
              content: json({ $ref: '#/components/schemas/General' })
            },
            ...(studio
              ? {
                  '401': {
                    description: 'Sign in to Studio first.',
                    content: json({ type: 'object', properties: { message: { type: 'string' } } })
                  }
                }
              : {}),
            '404': studio
              ? { description: 'Project not found.' }
              : { description: 'No published release.', content: json(missing) },
            '500': { description: 'The server could not read the settings.' }
          }
        }
      }
    },
    components: {
      securitySchemes,
      schemas: {
        ...imageSchemas,
        General: {
          type: 'object',
          required: ['name', 'languages'],
          additionalProperties: false,
          properties: {
            name: { type: 'string', minLength: 1, maxLength: 100 },
            languages: {
              type: 'array',
              items: { type: 'string' },
              minItems: 1,
              uniqueItems: true,
              description: 'Ordered language tags. The first is the default language.',
              examples: [['en', 'de']]
            }
          }
        }
      }
    }
  }
}
