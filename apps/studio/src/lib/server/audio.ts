import { randomUUID } from 'node:crypto'
import { BlobSource, Input, MP3, MP4, OGG, WAVE, FLAC, type InputFormat } from 'mediabunny'
import type { AudioFile, StudioAudio, AudioAsset } from '@spatial-studio/core/tracks'
import { editTrack, fileVariants, invalid } from './track.ts'

const formats = new Map<InputFormat, AudioFile['mimeType']>([
  [MP3, 'audio/mpeg'],
  [MP4, 'audio/mp4'],
  [OGG, 'audio/ogg'],
  [WAVE, 'audio/wav'],
  [FLAC, 'audio/flac']
])
export async function inspectAudio(file: File): Promise<AudioFile> {
  const input = new Input({ source: new BlobSource(file), formats: [...formats.keys()] })
  try {
    const mimeType = formats.get(await input.getFormat())
    const track = await input.getPrimaryAudioTrack()
    if (!mimeType || !track || (await input.getVideoTracks()).length || !(await track.getCodec()))
      throw Error()
    const sampleRate = await track.getSampleRate(),
      channels = await track.getNumberOfChannels()
    const duration = await track.computeDuration()
    if (
      !Number.isFinite(duration) ||
      duration <= 0 ||
      !Number.isSafeInteger(sampleRate) ||
      sampleRate < 1 ||
      !Number.isSafeInteger(channels) ||
      channels < 1 ||
      (await track.getFirstTimestampOrNull()) === null
    )
      throw Error()
    return {
      id: randomUUID(),
      mimeType,
      size: file.size,
      duration,
      channels,
      sampleRate,
      bitrate: Math.max(1, Math.round((file.size * 8) / duration)),
      codecs: (await track.getCodecParameterString()) ?? String(await track.getCodec())
    }
  } catch {
    return invalid(
      'Choose an MP3, M4A, WAV, Ogg or FLAC file with a readable audio track and no video.'
    )
  } finally {
    input.dispose()
  }
}

export async function editAudio(form: FormData, languages: string[], previous?: StudioAudio) {
  const { item: audio, pending } = await editTrack<'audio', AudioAsset>(
    'audio',
    form,
    languages,
    previous,
    async ({ old, pending }) => {
      const files = await fileVariants(
        form,
        old?.variants ?? [],
        old?.chapters ?? [],
        pending,
        inspectAudio,
        (a, b) =>
          a.mimeType === b.mimeType &&
          a.codecs === b.codecs &&
          a.channels === b.channels &&
          a.sampleRate === b.sampleRate &&
          Math.round(a.bitrate / 1000) === Math.round(b.bitrate / 1000)
      )
      return { source: 'file', ...files }
    }
  )
  return { audio, pending }
}
