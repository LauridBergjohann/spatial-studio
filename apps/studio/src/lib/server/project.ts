import { readDraft, readPublished } from '@spatial-studio/storage/read'

export const draftDirectory = process.env.SPATIAL_DRAFT_DIR ?? '../../.local/drafts'
export const publishedDirectory = process.env.SPATIAL_PUBLISHED_DIR ?? '../../.local/published'

export const draft = () => readDraft(draftDirectory)
export const published = () => readPublished(publishedDirectory)
