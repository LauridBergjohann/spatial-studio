import type { RequestHandler } from './$types';
import { db } from '#lib/server/db.js';
import { bytes } from '#lib/server/media.js';
import { isPhoto } from '#lib/library.js';
import sharp from 'sharp';
import { z } from 'zod';
// A bounded, private cache. These previews are never delivery files.
const cache = new Map<string, Uint8Array<ArrayBuffer>>();
export const GET: RequestHandler = async ({ params }) => {
  const absent = () => new Response(null, { status: 404 });
  if (!z.uuid().safeParse(params.id).success) return absent();
  const a = (await db.query('SELECT * FROM file_access WHERE id=$1 AND allowed', [params.id])).rows[0];
  if (!a || !isPhoto(a.mime)) return absent();
  try {
    const key = [a.digest, sharp.versions.sharp, sharp.versions.vips, '420x320:inside:webp:76'].join(
      ':'
    );
    let data = cache.get(key);
    if (!data) {
      data = new Uint8Array(
        await sharp(await bytes(a))
          .resize(420, 320, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 76 })
          .toBuffer()
      );
      if (cache.size >= 100) cache.delete(cache.keys().next().value!);
      cache.set(key, data);
    }
    return new Response(data, { headers: { 'Content-Type': 'image/webp' } });
  } catch {
    return absent();
  }
};
