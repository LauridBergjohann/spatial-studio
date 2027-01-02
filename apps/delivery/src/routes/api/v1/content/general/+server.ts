import { generalEndpoint } from '@spatial-studio/content-api/read'
import { readPublished } from '@spatial-studio/storage/read'

export const GET = generalEndpoint(() =>
  readPublished(process.env.SPATIAL_PUBLISHED_DIR ?? '../../.local/published')
)
