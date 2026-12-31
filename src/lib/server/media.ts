import { createReadStream, openAsBlob } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile, lstat } from 'node:fs/promises';
import { join, basename } from 'node:path';
import sharp from 'sharp';
import type { PoolClient } from 'pg';
import { db, reader, mediaDirectory } from './db.ts';
import { ContentError, mediaPattern, type Asset } from '../content.ts';

const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
export const limit = 12 * 1024 * 1024;
export type Stored = Asset & { storage_key: string; digest: string };
export async function storeImage(
  data: Buffer,
  name: string,
  client: PoolClient,
  declared?: string
): Promise<Asset> {
  return persistImage(await prepareImage(data, name, declared), client);
}

export async function prepareImage(data: Buffer, name: string, declared?: string) {
  if (!data.length || data.length > limit)
    throw new ContentError('Pro Bild sind bis zu 12 MiB erlaubt.');
  const result = await decode(data, declared).catch(() => {
    throw new ContentError(
      'Ungültiges Bild. JPEG, PNG oder WebP mit bis zu 8192 px pro Seite und 32 MP wählen.'
    );
  });
  const { width, height, format } = result.info;
  const asset: Asset = {
    id: randomUUID(),
    name: basename(name).slice(0, 120),
    width,
    height,
    mime: 'image/' + format
  };
  return { asset, data: result.data, digest: hash(result.data) };
}
export type Prepared = Awaited<ReturnType<typeof prepareImage>>;
export async function persistImage(
  { asset, data, digest }: Prepared,
  client: PoolClient,
  imported = false,
  retry?: string
) {
  // A retry can recover a complete file even if the process died before COMMIT.
  const key = imported ? digest : (retry ?? randomUUID());
  if (retry && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(retry))
    throw new ContentError('Ungültige Upload-ID');
  const dir = mediaDirectory(true);
  const path = join(dir, key);
  try {
    await writeFile(path, data, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (
      (!imported && !retry) ||
      (error as NodeJS.ErrnoException).code !== 'EEXIST' ||
      !(await lstat(path)).isFile()
    )
      throw error;
    if (hash(await readFile(path)) !== digest)
      throw new ContentError('Abweichende Datei im Medienspeicher.');
  }
  await client.query(
    'INSERT INTO assets (id,storage_key,name,mime,width,height,digest) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [asset.id, key, asset.name, asset.mime, asset.width, asset.height, digest]
  );
  return asset;
}
async function decode(data: Buffer, declared?: string) {
  const input = sharp(data, { limitInputPixels: 32_000_000, failOn: 'warning' });
  const meta = await input.metadata();
  if (
    !['jpeg', 'png', 'webp'].includes(meta.format) ||
    (declared !== undefined && declared !== 'image/' + meta.format) ||
    (meta.pages ?? 1) > 1 ||
    Math.max(meta.width, meta.height) > 8192
  )
    throw new Error();
  return input.autoOrient().toFormat(meta.format, { quality: 95 }).toBuffer({ resolveWithObject: true });
}
export async function verifyBytes(asset: Stored) {
  if (!/^(?:[a-f0-9-]{36}|[a-f0-9]{64})$/.test(asset.storage_key)) throw Error('Dateischlüssel');
  const path = join(mediaDirectory(), asset.storage_key);
  if (!(await lstat(path)).isFile()) throw Error('Datei fehlt');
  const h = createHash('sha256');
  for await (const chunk of createReadStream(path, { highWaterMark: 1024 * 1024 })) h.update(chunk);
  if (h.digest('hex') !== asset.digest) throw Error('Prüfsumme');
  return path;
}
export async function bytes(asset: Stored) {
  if (!/^(?:[a-f0-9-]{36}|[a-f0-9]{64})$/.test(asset.storage_key)) throw new Error();
  const path = join(mediaDirectory(), asset.storage_key);
  if (!(await lstat(path)).isFile()) throw new Error();
  const data = await readFile(path);
  if (hash(data) !== asset.digest) throw new Error();
  return data;
}
export async function imageResponse(id: string, published: boolean, request?: Request) {
  const missing = () => new Response(null, { status: 404 });
  if (!mediaPattern.test('/private/' + id)) return missing();
  const query = published
    ? 'SELECT * FROM delivery_images WHERE id=$1'
    : 'SELECT * FROM file_access WHERE id=$1 AND allowed';
  const asset = (await (published ? reader : db).query<Stored>(query, [id])).rows[0];
  if (!asset) return missing();
  try {
    const pdf =
      asset.mime === 'application/pdf' ? await openAsBlob(await verifyBytes(asset)) : undefined;
    const body = pdf ? Buffer.alloc(0) : await bytes(asset);
    const headers = new Headers({
      'Content-Type': asset.mime,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
      'Content-Length': String(pdf?.size ?? body.length)
    });
    if (
      published &&
      [
        'image/webp',
        'image/jpeg',
        'image/png',
        'image/vnd.radiance',
        'text/vtt',
        'video/mp4',
        'video/webm',
        'model/gltf-binary',
        'application/octet-stream',
        'application/json',
        'application/pdf',
        'text/csv',
        'application/xml'
      ].includes(asset.mime)
    )
      headers.set('Access-Control-Allow-Origin', process.env.WEBSITE_ORIGIN!);
    if (
      asset.mime !== 'text/vtt' &&
      (asset.mime === 'image/vnd.radiance' ||
        (!asset.mime.startsWith('image/') && !asset.mime.startsWith('video/')))
    ) {
      const extension =
        asset.mime === 'text/csv'
          ? 'csv'
          : asset.mime === 'application/xml'
            ? 'xml'
            : asset.mime === 'application/octet-stream'
              ? 'bin'
              : asset.mime === 'application/pdf'
                ? 'pdf'
                : asset.mime === 'model/gltf-binary'
                  ? 'glb'
                  : asset.mime === 'image/vnd.radiance'
                    ? 'hdr'
                    : 'json';
      headers.set('Content-Disposition', 'attachment; filename="' + id + '.' + extension + '"');
    }
    if (pdf) return new Response(request?.method === 'HEAD' ? null : pdf, { headers });
    if (asset.mime.startsWith('video/')) {
      headers.set('Accept-Ranges', 'bytes');
      const range = request?.headers.get('range');
      if (range && request?.method === 'GET') {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range);
        const start = m?.[1] ? Number(m[1]) : Math.max(0, body.length - Number(m?.[2]));
        const last = m?.[1] && m[2] ? Math.min(Number(m[2]), body.length - 1) : body.length - 1;
        if (!m || !Number.isSafeInteger(start) || start > last) {
          headers.set('Content-Range', 'bytes */' + body.length);
          headers.set('Content-Length', '0');
          return new Response(null, { status: 416, headers });
        }
        headers.set('Content-Length', String(last - start + 1));
        headers.set('Content-Range', 'bytes ' + start + '-' + last + '/' + body.length);
        return new Response(new Uint8Array(body.subarray(start, last + 1)), { status: 206, headers });
      }
    }
    return new Response(request?.method === 'HEAD' ? null : new Uint8Array(body), { headers });
  } catch {
    return missing();
  }
}
