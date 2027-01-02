import { randomUUID } from 'node:crypto'
import { BlobSource, Input, MP4, WEBM } from 'mediabunny'
import type { StudioImage } from '@spatial-studio/core/images'
import {
  youtubeId,
  type VideoFile,
  type StudioVideo,
  type VideoAsset
} from '@spatial-studio/core/videos'

import { editTrack, fileVariants, invalid, readChapters } from './track.ts'
export { InvalidTrack as InvalidVideo, readChapters } from './track.ts'

export async function inspectVideo(file: File): Promise<VideoFile> {
  const input = new Input({ source: new BlobSource(file), formats: [MP4, WEBM] })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.getCodec())) throw Error()
    const format = await input.getFormat()
    const duration = await track.computeDuration()
    const width = await track.getDisplayWidth(),
      height = await track.getDisplayHeight()
    if (
      !Number.isFinite(duration) ||
      duration <= 0 ||
      width < 1 ||
      height < 1 ||
      (await track.getFirstTimestampOrNull()) === null
    )
      throw Error()
    return {
      id: randomUUID(),
      mimeType: format === MP4 ? 'video/mp4' : 'video/webm',
      width,
      height,
      size: file.size,
      duration,
      bitrate: Math.round((file.size * 8) / duration),
      codecs: (await track.getCodecParameterString()) ?? String(await track.getCodec())
    }
  } catch {
    return invalid('Choose a valid MP4 or WebM file with a readable video track.')
  } finally {
    input.dispose()
  }
}

export async function editVideo(
  form: FormData,
  languages: string[],
  images: StudioImage[],
  previous?: StudioVideo
) {
  const { item: video, pending } = await editTrack<'video', VideoAsset>(
    'video',
    form,
    languages,
    previous,
    async ({ old, text, pending }) => {
      const posterId = text('poster')
      if (posterId && !images.some((i) => i.id === posterId))
        invalid('Choose a poster from this project.')
      const poster = posterId ? { id: posterId } : undefined
      const source = text('source')
      if (source === 'youtube') {
        const id = youtubeId(text('youtube', 2048))
        if (!id) return invalid('Enter a YouTube video URL or an 11-character video ID.')
        return {
          source,
          youtubeId: id,
          poster,
          chapters: readChapters(form, old?.chapters ?? [])
        }
      } else if (source === 'file') {
        const files = await fileVariants(
          form,
          old?.source === 'file' ? old.variants : [],
          old?.chapters ?? [],
          pending,
          inspectVideo,
          (a, b) =>
            a.width === b.width &&
            a.height === b.height &&
            a.mimeType === b.mimeType &&
            a.codecs === b.codecs
        )
        return { source, poster, ...files }
      }
      return invalid('Choose File or YouTube.')
    }
  )
  return { video, pending }
}
