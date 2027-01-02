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
const chapter = {
  type: 'object',
  required: ['start', 'label'],
  properties: {
    start: { type: 'number', minimum: 0 },
    label: str,
    translations: { type: 'object', additionalProperties: str }
  }
}
const commonVideo = {
  poster: {
    type: 'object',
    required: ['id'],
    properties: { id: uuid },
    description: 'Image reference or expanded image when expand=poster.'
  },
  chapters: list(chapter)
}
const audioMimeTypes = ['audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/flac', 'audio/wav']
const audioMeta = { ...metadata, type: { const: 'audio' } }
const audioVersion = { title: str, description: str, asset: ref('AudioAsset') }
const videoMeta = { ...metadata, type: { const: 'video' } }
const videoVersion = { title: str, description: str, asset: ref('VideoAsset') }
export const imageSchemas = {
  AudioVariant: {
    type: 'object',
    required: [
      'id',
      'mimeType',
      'sampleRate',
      'channels',
      'duration',
      'size',
      'bitrate',
      'codecs',
      'url'
    ],
    properties: {
      id: uuid,
      mimeType: { enum: audioMimeTypes },
      sampleRate: positive,
      channels: positive,
      duration: { type: 'number', exclusiveMinimum: 0 },
      size: positive,
      bitrate: positive,
      codecs: str,
      url: { ...str, format: 'uri' }
    }
  },
  AudioAsset: {
    type: 'object',
    required: ['source', 'duration', 'chapters', 'variants'],
    properties: {
      source: { const: 'file' },
      duration: { type: 'number', exclusiveMinimum: 0 },
      chapters: list(chapter),
      variants: { ...list(ref('AudioVariant')), minItems: 1 }
    }
  },
  Audio: {
    type: 'object',
    required: [...Object.keys(audioMeta), 'default', 'localizations'],
    properties: {
      ...audioMeta,
      default: { type: 'object', required: ['asset'], properties: audioVersion },
      localizations: {
        type: 'object',
        additionalProperties: { type: 'object', properties: audioVersion }
      }
    }
  },
  LocalizedAudio: {
    type: 'object',
    required: [...Object.keys(audioMeta), 'language', 'assetLanguage', 'asset'],
    properties: { ...audioMeta, ...audioVersion, language: str, assetLanguage: str }
  },
  VideoVariant: {
    type: 'object',
    required: ['id', 'mimeType', 'width', 'height', 'duration', 'size', 'bitrate', 'codecs', 'url'],
    properties: {
      id: uuid,
      mimeType: { enum: ['video/mp4', 'video/webm'] },
      width: positive,
      height: positive,
      duration: { type: 'number', exclusiveMinimum: 0 },
      size: positive,
      bitrate: positive,
      codecs: str,
      url: { ...str, format: 'uri' }
    }
  },
  VideoAsset: {
    oneOf: [
      {
        type: 'object',
        required: ['source', 'chapters', 'duration', 'variants'],
        properties: {
          ...commonVideo,
          source: { const: 'file' },
          duration: { type: 'number', exclusiveMinimum: 0 },
          variants: { ...list(ref('VideoVariant')), minItems: 1 }
        }
      },
      {
        type: 'object',
        required: ['source', 'chapters', 'youtubeId'],
        properties: {
          ...commonVideo,
          source: { const: 'youtube' },
          youtubeId: { ...str, pattern: '^[a-zA-Z0-9_-]{11}$' }
        }
      }
    ]
  },
  Video: {
    type: 'object',
    required: [...Object.keys(videoMeta), 'default', 'localizations'],
    properties: {
      ...videoMeta,
      default: { type: 'object', required: ['asset'], properties: videoVersion },
      localizations: {
        type: 'object',
        additionalProperties: { type: 'object', properties: videoVersion }
      }
    }
  },
  LocalizedVideo: {
    type: 'object',
    required: [...Object.keys(videoMeta), 'language', 'assetLanguage', 'asset'],
    properties: { ...videoMeta, ...videoVersion, language: str, assetLanguage: str }
  },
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
  MediaItem: {
    oneOf: [
      ref('Image'),
      ref('LocalizedImage'),
      ref('Video'),
      ref('LocalizedVideo'),
      ref('Audio'),
      ref('LocalizedAudio')
    ]
  },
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
  const expand = query('expand', { enum: ['poster'] })
  const byId = { name: 'id', in: 'path', required: true, schema: uuid }
  const lang = {
    ...query('lang'),
    description:
      'Resolve text and asset fallbacks for a configured language. Omit for all translations.'
  }
  const failure = (description: string) => ({ description })
  const responses = {
    ...(project.length ? { 401: failure('Sign in to Studio first.') } : {}),
    404: failure('No matching project, release or media.')
  }
  const content = (name: string) => ({
    description: 'Media metadata',
    headers,
    content: { 'application/json': { schema: ref(name) } }
  })
  return {
    [path]: {
      get: {
        operationId: 'listMedia',
        summary: 'Browse images, videos and audio',
        parameters: [
          ...project,
          lang,
          expand,
          query('type', { enum: ['image', 'video', 'audio'] }),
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
        summary: 'Read one media item',
        parameters: [...project, byId, lang, expand],
        responses: { ...responses, 200: content('MediaItem'), 400: failure('Invalid language.') }
      }
    },
    [path + '/files/{id}']: {
      get: {
        operationId: 'getMediaFile',
        summary: 'Read an active media variant',
        parameters: [
          ...project,
          byId,
          {
            in: 'header',
            name: 'Range',
            schema: str,
            description: 'One byte range, for example bytes=0-1023.'
          }
        ],
        responses: {
          ...responses,
          200: {
            description: 'Media bytes',
            headers,
            content: Object.fromEntries(
              [...mimeTypes, ...audioMimeTypes, 'video/mp4', 'video/webm'].map((mime) => [mime, {}])
            )
          },
          206: {
            description: 'Partial media response',
            headers: { ...headers, 'Content-Range': { schema: str } }
          },
          416: failure('Range not satisfiable.'),
          503: failure('Storage unavailable.')
        }
      }
    }
  }
}
