import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash, randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { prepareImage, type Prepared } from './media.ts';
import { requireValue } from './records.ts';
import { ContentError, type Fields } from '../content.ts';
import { geometry, environment, sidecar } from './model.ts';
import { video } from './video.ts';
import { isPhoto } from '../library.ts';
const execute = promisify(execFile);
const limits = { maxBuffer: 512 * 1024, timeout: 20000, windowsHide: true };
async function pdf<T>(data: Buffer, work: (path: string, dir: string) => Promise<T>) {
  const dir = await mkdtemp(join(tmpdir(), 'studio-pdf-'));
  try {
    const path = join(dir, 'source.pdf');
    await writeFile(path, data, { flag: 'wx', mode: 0o600 });
    return await work(path, dir);
  } catch (e) {
    if (e instanceof ContentError) throw e;
    throw new ContentError('PDF prüfen. Lokales Poppler mit pdfinfo und pdftoppm erforderlich.');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
export async function renderPage(data: Buffer, page: number, name: string) {
  return pdf(data, async (path, dir) => {
    const engine = (await execute('pdftoppm', ['-v'], limits)).stderr.split(/\r?\n/)[0];
    const max = 1400;
    await execute(
      'pdftoppm',
      [
        '-png',
        '-f',
        String(page),
        '-l',
        String(page),
        '-singlefile',
        '-scale-to',
        String(max),
        path,
        join(dir, 'page')
      ],
      limits
    );
    const bytes = await readFile(join(dir, 'page.png'));
    const image = await prepareImage(bytes, name + ' · S. ' + page + '.png', 'image/png');
    return {
      image,
      recipe: {
        page,
        max,
        engine,
        format: 'png',
        sharp: sharp.versions.sharp,
        vips: sharp.versions.vips
      }
    };
  });
}
export async function prepareFile(f: File): Promise<{ image: Prepared; spec: Fields }> {
  const data = Buffer.from(await f.arrayBuffer());
  requireValue(data.length > 0 && data.length <= 64 * 1024 * 1024, 'Datei bis 64 MiB wählen');
  const ext = f.name.split('.').at(-1)?.toLowerCase();
  if (isPhoto(f.type) || ['jpg', 'jpeg', 'png', 'webp'].includes(ext ?? '')) {
    const image = await prepareImage(data, f.name, f.type || undefined);
    return { image, spec: { size: image.data.length } };
  }
  const spec: Fields = { size: data.length };
  let mime: string;
  if (ext === 'pdf' && data.subarray(0, 5).toString() === '%PDF-') {
    mime = 'application/pdf';
    const { stdout } = await pdf(data, (path) => execute('pdfinfo', [path], limits));
    spec.pages = Number(/^Pages:\s+(\d+)/m.exec(stdout)?.[1]);
    requireValue(
      spec.pages > 0 && spec.pages <= 5000 && /^Encrypted:\s+no/m.test(stdout),
      'PDF verschlüsselt oder Seitenzahl ungültig'
    );
  } else if (ext === 'vtt') {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(data).replaceAll('\r\n', '\n');
    requireValue(
      data.length <= 1024 * 1024 &&
        /^WEBVTT[^\n]*\n\n/.test(text) &&
        !/[<>\0]/.test(text.replaceAll('-->', '')),
      'WebVTT ohne Markup wählen'
    );
    let cues = 0;
    for (const cue of text
      .trim()
      .split(/\n{2,}/)
      .slice(1)) {
      const lines = cue.split('\n'),
        i = lines[0].includes('-->') ? 0 : 1;
      const times = lines[i]?.split(/\s+-->\s+/);
      const seconds = (s: string) => s.split(':').reduce((n, x) => n * 60 + Number(x), 0);
      requireValue(
        times?.length === 2 &&
          times.every((t) => /^(?:\d{2,}:)?[0-5]\d:[0-5]\d\.\d{3}$/.test(t)) &&
          seconds(times[1]) > seconds(times[0]) &&
          lines[i + 1]?.trim(),
        'WebVTT · Zeit und Text prüfen'
      );
      cues++;
    }
    requireValue(cues > 0, 'Untertitel fehlen');
    mime = 'text/vtt';
    spec.cues = cues;
  } else if (ext === 'mp4' || ext === 'webm') {
    const v = video(data, ext);
    mime = v.mime;
    Object.assign(spec, v);
  } else if (ext === 'glb' || ext === 'hdr' || ext === 'json') {
    const info = ext === 'glb' ? geometry(data) : ext === 'hdr' ? environment(data) : sidecar(data);
    mime = info.mime;
    Object.assign(spec, info);
  } else throw new ContentError('Dateiformat nicht unterstützt.');
  const asset = {
    id: randomUUID(),
    name: basename(f.name).slice(0, 120),
    width: spec.width ?? 0,
    height: spec.height ?? 0,
    mime
  };
  return { image: { data, asset, digest: createHash('sha256').update(data).digest('hex') }, spec };
}
