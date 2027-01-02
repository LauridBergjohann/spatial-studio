const str = { type: 'string' }
const uuid = { ...str, format: 'uuid' }
const positive = { type: 'integer', minimum: 1 }
const point = { type: 'number', minimum: 0, maximum: 1 }
const ref = (name: string) => ({ $ref: '#/components/schemas/' + name })
const list = (items: object) => ({ type: 'array', items })
const texts = { title: str, alt: str, description: str, caption: str }
const metadata = {
  id: uuid,
  type: { const: 'image' },
  name: str,
  tags: list(str),
  credit: { type: ['string', 'null'] },
  license: { type: ['object', 'null'], properties: { name: str, url: { ...str, format: 'uri' } } },
  createdAt: { ...str, format: 'date-time' },
  updatedAt: { ...str, format: 'date-time' }
}
const version = { ...texts, asset: ref('ImageAsset') }
const mimeTypes = ['image/jpeg', 'image/webp', 'image/avif', 'image/png']
export const imageSchemas = {
  ImageVariant: {
    type: 'object',
    required: ['id', 'mimeType', 'size', 'width', 'height', 'url'],
    properties: {
      id: uuid,
      mimeType: { enum: mimeTypes },
      size: positive,
      width: positive,
      height: positive,
      url: { ...str, format: 'uri' }
    }
  },
  ImageAsset: {
    type: 'object',
    required: ['variants', 'focalPoint'],
    properties: {
      variants: { ...list(ref('ImageVariant')), minItems: 1 },
      focalPoint: { type: 'object', required: ['x', 'y'], properties: { x: point, y: point } }
    }
  },
  Image: {
    type: 'object',
    required: [...Object.keys(metadata), 'default', 'localizations'],
    properties: {
      ...metadata,
      default: { type: 'object', required: ['asset'], properties: version },
      localizations: {
        type: 'object',
        additionalProperties: { type: 'object', properties: version }
      }
    }
  },
  LocalizedImage: {
    type: 'object',
    required: [...Object.keys(metadata), 'language', 'assetLanguage', 'asset'],
    properties: {
      ...metadata,
      ...version,
      language: str,
      assetLanguage: str
    }
  },
  MediaItem: { oneOf: [ref('Image'), ref('LocalizedImage')] },
  MediaList: {
    type: 'object',
    required: ['items', 'pagination'],
    properties: {
      items: list(ref('MediaItem')),
      pagination: {
        type: 'object',
        required: ['total', 'limit', 'offset'],
        properties: { total: { type: 'integer' }, offset: { type: 'integer' }, limit: positive }
      }
    }
  }
}

export function imagePaths(path: string, project: object[], headers: object) {
  const query = (name: string, schema: object = str) => ({ in: 'query', name, schema })
  const byId = { name: 'id', in: 'path', required: true, schema: uuid }
  const lang = {
    ...query('lang'),
    description:
      'Resolve text and asset fallbacks for a configured language. Omit for all translations.'
  }
  const failure = (description: string) => ({ description })
  const responses = {
    ...(project.length ? { 401: failure('Sign in to Studio first.') } : {}),
    404: failure('No matching project, release or image.')
  }
  const content = (name: string) => ({
    description: 'Image metadata',
    headers,
    content: { 'application/json': { schema: ref(name) } }
  })
  return {
    [path]: {
      get: {
        operationId: 'listMedia',
        summary: 'Browse images',
        parameters: [
          ...project,
          lang,
          query('type', { enum: ['image'] }),
          query('search'),
          query('tag'),
          query('limit', { ...positive, maximum: 100, default: 20 }),
          query('offset', { type: 'integer', minimum: 0, default: 0 })
        ],
        responses: {
          ...responses,
          200: content('MediaList'),
          400: failure('Invalid language, type or pagination.')
        }
      }
    },
    [path + '/{id}']: {
      get: {
        operationId: 'getMedia',
        summary: 'Read one image',
        parameters: [...project, byId, lang],
        responses: { ...responses, 200: content('MediaItem'), 400: failure('Invalid language.') }
      }
    },
    [path + '/files/{id}']: {
      get: {
        operationId: 'getImageFile',
        summary: 'Read an active image variant',
        parameters: [...project, byId],
        responses: {
          ...responses,
          200: {
            description: 'Image bytes',
            headers,
            content: Object.fromEntries(mimeTypes.map((mime) => [mime, {}]))
          },
          503: failure('Storage unavailable.')
        }
      }
    }
  }
}
