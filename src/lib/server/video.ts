import { requireValue } from './records.ts';
import { ContentError } from '../content.ts';
// Structural validation. Codec support is verified by the local player.
export function video(data: Buffer, ext: string) {
  const bad = 'Videospur oder Container ungültig';
  try {
    if (ext === 'mp4') {
      function boxes(buf: Buffer) {
        const rows: { tag: string; body: Buffer }[] = [];
        for (let p = 0; p < buf.length;) {
          const tag = buf.toString('ascii', p + 4, p + 8);
          const size = buf.readUInt32BE(p);
          const len = size === 1 ? Number(buf.readBigUInt64BE(p + 8)) : size || buf.length - p;
          const skip = size === 1 ? 16 : 8;
          requireValue(len >= skip && p + len <= buf.length && rows.length < 20000, bad);
          rows.push({ tag, body: buf.subarray(p + skip, p + len) });
          p += len;
        }
        return rows;
      }
      const main = boxes(data);
      requireValue(
        main[0].tag === 'ftyp' && main.some((x) => x.tag === 'mdat' && x.body.length > 0),
        bad
      );
      const movie = boxes(main.find((x) => x.tag === 'moov')!.body);
      for (const track of movie.filter((x) => x.tag === 'trak')) {
        const entries = boxes(track.body);
        const media = boxes(entries.find((x) => x.tag === 'mdia')!.body);
        if (media.find((x) => x.tag === 'hdlr')!.body.toString('ascii', 8, 12) !== 'vide') continue;
        const head = entries.find((x) => x.tag === 'tkhd')!.body;
        const width = head.readUInt16BE(head.length - 8),
          height = head.readUInt16BE(head.length - 4);
        const meta = media.find((x) => x.tag === 'mdhd')!.body;
        const pos = meta[0] ? 20 : 12;
        const scale = meta.readUInt32BE(pos),
          length = meta[0] ? Number(meta.readBigUInt64BE(pos + 4)) : meta.readUInt32BE(pos + 4);
        requireValue(width && height && scale, bad);
        return { mime: 'video/mp4', width, height, seconds: Number((length / scale).toFixed(2)) };
      }
    } else {
      function vint(p: number, id: boolean) {
        const k = Math.clz32(data[p]) - 24;
        requireValue(k >= 0 && k < (id ? 4 : 8) && p + k < data.length, bad);
        let n = id ? data[p] : data[p] & ((1 << (7 - k)) - 1);
        for (let i = 1; i <= k; i++) n = n * 256 + data[p + i];
        return { n, end: p + k + 1, unknown: !id && n >= 2 ** (7 * (k + 1)) - 1 };
      }
      let matched = false,
        width = 0,
        height = 0,
        cluster = false,
        codec = '';
      requireValue(data.readUInt32BE(0) === 0x1a45dfa3, bad);
      function inspect(p: number, end: number, depth: number) {
        requireValue(depth < 8, bad);
        while (p < end) {
          const key = vint(p, true),
            len = vint(key.end, false);
          const next = len.unknown ? end : len.end + len.n;
          requireValue(next <= end, bad);
          const body = data.subarray(len.end, next);
          if (key.n === 0x4282) matched = body.toString() === 'webm';
          if (key.n === 0x1f43b675 && body.length > 8) cluster = true;
          if (key.n === 0x86 && body.length <= 24 && body.toString().startsWith('V_'))
            codec = body.toString();
          if (key.n === 0xb0) width = body.readUIntBE(0, body.length);
          if (key.n === 0xba) height = body.readUIntBE(0, body.length);
          if ([0x1a45dfa3, 0x18538067, 0x1654ae6b, 0xae, 0xe0].includes(key.n))
            inspect(len.end, next, depth + 1);
          p = next;
        }
      }
      inspect(0, data.length, 0);
      requireValue(matched && width && height && cluster && codec, bad);
      return { mime: 'video/webm', width, height, codec };
    }
  } catch {
    throw new ContentError(bad);
  }
  throw new ContentError(bad);
}
