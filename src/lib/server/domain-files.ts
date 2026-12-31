import { createReadStream, constants } from 'node:fs';
import { copyFile, lstat, open, readFile, realpath, unlink, writeFile } from 'node:fs/promises';
import { join, resolve, basename, sep } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { ContentError, privateUrl, type Fields } from '../content.ts';
import { mediaDirectory, transaction } from './db.ts';
import { identity, freeze, requireValue, type Client } from './records.ts';

export const mimes: Record<string, string> = {
  photo: 'image/webp',
  pdf: 'application/pdf',
  csv: 'text/csv',
  xml: 'application/xml',
  targets: 'application/octet-stream',
  low: 'model/gltf-binary',
  high: 'model/gltf-binary',
  scene: 'model/gltf-binary',
  inspection: 'application/json',
  runtime: 'application/json'
};
const sha = (x: Buffer) => createHash('sha256').update(x).digest('hex');
export async function checksum(path: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path, { highWaterMark: 1024 * 1024 })) hash.update(chunk);
  return hash.digest('hex');
}
export async function safePath(root: string, path: string) {
  requireValue(/^\/?[\w./-]+$/.test(path) && !path.includes('..'), 'Dateiname prüfen');
  const p = resolve(root, path.replace(/^\//, ''));
  requireValue(
    p.startsWith(root + sep) &&
      (await realpath(p)).toLowerCase() === p.toLowerCase() &&
      (await lstat(p)).isFile(),
    'Quelldatei oder Verknüpfung prüfen'
  );
  return p;
}
export async function pdfCount(path: string) {
  const f = await open(path, 'r');
  try {
    const buf = Buffer.alloc(5);
    await f.read(buf, 0, 5, 0);
    requireValue(buf.toString() === '%PDF-', 'PDF · Dateikopf');
  } finally {
    await f.close();
  }
  const { stdout } = await promisify(execFile)('pdfinfo', [path], {
    maxBuffer: 524288,
    timeout: 30000,
    windowsHide: true
  }).catch(() => {
    throw new ContentError('PDF · Datei oder pdfinfo prüfen');
  });
  const n = Number(/^Pages:\s+(\d+)/m.exec(stdout)?.[1]);
  requireValue(
    n > 0 && n <= 5000 && /^Encrypted:\s+no/m.test(stdout),
    'PDF · verschlüsselt oder ungültig'
  );
  return n;
}
export type Bound = { fileId: string; mediaId: string };
type Fact = {
  pair: Bound;
  size: number;
  digest: string;
  mime: string;
  spec: Fields;
  path: string;
  width: number;
  height: number;
};
export function storage(c: Client, write: boolean, journal: string[]) {
  const manifest: Record<string, string> = {},
    cache = new Map<string, Fact>();
  const take = async (
    root: string,
    path: string,
    role: string,
    parent?: Fact,
    page?: number,
    generated?: Buffer
  ): Promise<Fact> => {
    const abs = generated ? '' : await safePath(root, path);
    const size = generated?.length ?? (await lstat(abs)).size;
    const max =
      role === 'pdf'
        ? 96
        : role === 'photo'
          ? 12
          : ['inspection', 'runtime', 'csv', 'xml'].includes(role)
            ? 8
            : 64;
    requireValue(size > 0 && size <= max * 1024 ** 2, role + ' · bis ' + max + ' MiB');
    const digest = generated ? sha(generated) : await checksum(abs);
    const purpose = parent ? role + ':' + parent.digest + ':' + (page ?? 0) : role;
    manifest[purpose + ':' + path] = digest;
    const key = purpose + ':' + digest,
      known = cache.get(key);
    if (known) return known;
    let width = 0,
      height = 0;
    const spec: Fields = { size, domainRole: role };
    let mime = mimes[role];
    requireValue(mime, 'Dateityp');
    if (role === 'photo') {
      const input = sharp(generated ?? abs, { limitInputPixels: 32000000, failOn: 'warning' }),
        s = await input.metadata();
      requireValue(
        ['jpeg', 'webp', 'png'].includes(s.format) &&
          s.width <= 8192 &&
          s.height <= 8192 &&
          (s.pages ?? 1) === 1,
        'Bildformat ' + path
      );
      await input.resize(8, 8).toBuffer();
      width = s.width;
      height = s.height;
      mime = 'image/' + s.format;
    } else if (role === 'pdf') spec.pages = await pdfCount(abs);
    else if (mime === 'model/gltf-binary') {
      const f = await open(abs, 'r');
      try {
        const b = Buffer.alloc(20);
        await f.read(b, 0, 20, 0);
        requireValue(
          b.toString('ascii', 0, 4) === 'glTF' &&
            b.readUInt32LE(4) === 2 &&
            b.readUInt32LE(8) === size &&
            b.readUInt32LE(12) < size - 20 &&
            b.toString('ascii', 16, 20) === 'JSON',
          role + ' · GLB'
        );
      } finally {
        await f.close();
      }
    }
    const old = (
      await c.query(
        'SELECT a.* FROM domain_files f JOIN file_access a ON a.id=f.file_id WHERE f.sha=$1 AND f.role=$2',
        [digest, purpose]
      )
    ).rows[0];
    const id = old?.id ?? randomUUID(),
      pair: Bound = { fileId: id, mediaId: old?.media_id ?? '' };
    if (old) {
      requireValue(
        old.allowed &&
          !old.archived &&
          old.mime === mime &&
          old.digest === digest &&
          old.source_file === (parent?.pair.fileId ?? null) &&
          (await checksum(await safePath(mediaDirectory(), old.storage_key))) === digest,
        'Bestandsdatei abweichend oder gesperrt · ' + path
      );
    } else if (write) {
      const dest = join(mediaDirectory(true), id);
      if (generated) await writeFile(dest, generated, { flag: 'wx', mode: 0o600 });
      else await copyFile(abs, dest, constants.COPYFILE_EXCL);
      journal.push(id);
      requireValue((await checksum(dest)) === digest, 'Datei während der Übernahme geändert');
      const name = basename(path),
        medium = await identity(c, 'media', id, { fileId: id, hash: digest, name });
      pair.mediaId = medium.id;
      await c.query(
        'INSERT INTO assets(id,storage_key,name,mime,width,height,digest,media_id) VALUES($1,$1::uuid::text,$2,$3,$4,$5,$6,$7)',
        [id, name, mime, width, height, digest, medium.id]
      );
      await c.query('INSERT INTO file_facts VALUES($1,$2,$3,$4)', [
        id,
        parent?.pair.fileId,
        spec,
        parent ? { page, source: parent.digest, profile: role } : null
      ]);
      await c.query('INSERT INTO domain_files VALUES($1,$2,$3)', [digest, purpose, id]);
      await freeze(c, medium);
    }
    const fact = { pair, digest, path: abs, size, spec, mime, width, height };
    cache.set(key, fact);
    return fact;
  };
  return {
    take,
    manifest,
    photo: async (root: string, path: string) =>
      privateUrl((await take(root, path, 'photo')).pair.fileId),
    count: () => cache.size
  };
}
export type Storage = ReturnType<typeof storage>;
export async function guardedFiles<T>(work: (c: Client, journal: string[]) => Promise<T>) {
  const journal: string[] = [];
  try {
    return await transaction((c) => work(c, journal));
  } catch (e) {
    // On uncertain commit only remove our own random keys after checking a new connection.
    if (journal.length)
      await transaction(async (c) => {
        const live = new Set(
          (
            await c.query('select storage_key from assets where storage_key=any($1)', [journal])
          ).rows.map((r) => r.storage_key)
        );
        for (const id of journal) if (!live.has(id)) await unlink(join(mediaDirectory(), id));
      });
    throw e;
  }
}
export async function readText(path: string) {
  return new TextDecoder('utf-8', { fatal: true }).decode(await readFile(path));
}
