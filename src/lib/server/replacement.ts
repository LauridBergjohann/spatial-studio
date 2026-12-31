import { readdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import sharp from 'sharp';
import { privateUrl, type Fields, ContentError } from '../content.ts';
import { keys } from '../domain.ts';
import { inventory, inventoryRows, changes } from './inventory.ts';
import { mediaDirectory } from './db.ts';
import { requireValue, type Client, change, digest, uuid } from './records.ts';
import { readText, storage, guardedFiles, checksum } from './domain-files.ts';
import { bytes } from './media.ts';
import { reindex } from './publication.ts';
import { checkDomain } from './domain-store.ts';
const valid = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,60}$/;
export async function inbox() {
  const dir = mediaDirectory() + '-inbox';
  try {
    if ((await realpath(dir)).toLowerCase() !== dir.toLowerCase()) return [];
    return (await readdir(dir, { withFileTypes: true }))
      .filter((d) => d.isDirectory() && !d.isSymbolicLink() && valid.test(d.name))
      .map((d) => d.name);
  } catch {
    return [];
  }
}
async function current(c: Client, id: string) {
  const item = (
    await c.query(
      "SELECT * FROM content_items WHERE id=$1 AND draft->>'domain'='kit' AND archived_at IS NULL",
      [uuid.parse(id)]
    )
  ).rows[0];
  requireValue(item, 'Bausatz fehlt');
  const a = (
    await c.query('SELECT * FROM file_access WHERE id=$1 AND allowed', [
      item.draft.files.inspection.fileId
    ])
  ).rows[0];
  requireValue(a, 'Inspektionsdatei gesperrt');
  const data = JSON.parse((await bytes(a)).toString());
  return { item, rows: inventoryRows(data) };
}
export async function table(c: Client, id: string) {
  const { item, rows } = await current(c, id);
  return {
    rows,
    version: item.version,
    folders: await inbox(),
    pages: item.draft.pages.map((p: Fields) => p.number)
  };
}
// Only an enumerated subdirectory and fixed filenames are accepted, never user paths.
export async function replaceKit(q: Fields) {
  const apply = q.action === 'adopt';
  return guardedFiles(async (c, journal) => {
    if (apply) await c.query('SELECT pg_advisory_xact_lock(40404)');
    const { item, rows: old } = await current(c, q.id),
      d = item.draft;
    requireValue(item.version === q.version, 'Versionskonflikt · Bausatz');
    requireValue((await inbox()).includes(q.folder), 'Importordner wählen');
    const root = join(mediaDirectory() + '-inbox', q.folder),
      store = storage(c, apply, journal);
    const numbers = String(q.pages)
      .split(',')
      .map((x) => Number(x.trim()));
    requireValue(
      numbers.length <= 24 &&
        numbers.every((n) => Number.isSafeInteger(n) && n >= 1) &&
        new Set(numbers).size === numbers.length,
      '1 bis 24 einzelne Seiten'
    );
    const take = async (name: string, role: string) =>
      store.take(root, name, role).catch((e) => {
        if (e instanceof ContentError) throw e;
        throw new ContentError(name + ' fehlt oder ist nicht lesbar');
      });
    const pdf = await take('guide.pdf', 'pdf'),
      csv = await take('parts.csv', 'csv'),
      xml = await take('parts.xml', 'xml'),
      inspection = await take('inspection.json', 'inspection'),
      targets = await take('targets.bin', 'targets');
    const foreign = await c.query(
      `SELECT FROM approved_kits k JOIN assets a ON a.id=(k.witness#>>'{files,pdf,fileId}')::uuid
       WHERE k.document_id<>$1 AND a.digest=$2 AND k.witness->>'source'<>$3 LIMIT 1`,
      [item.id, pdf.digest, d.source]
    );
    requireValue(!foreign.rowCount, d.source + ' · PDF-Version gehört zu einem anderen Bausatz');
    const i = JSON.parse(await readText(inspection.path)),
      g = d.base.geometry;
    const counts = inventory(i, await readText(csv.path), await readText(xml.path), {
      id: d.source,
      frame: g.revision,
      low: g.low.revision,
      high: g.high.revision,
      targets: targets.digest,
      steps: d.steps
    });
    const list = inventoryRows(i);
    const signature = digest([q.id, q.version, store.manifest, numbers]);
    requireValue(
      numbers.every((n) => n <= pdf.spec.pages),
      'Vorschauseite fehlt in PDF'
    );
    if (!apply)
      return {
        signature,
        changes: changes(old, list),
        counts,
        pages: pdf.spec.pages,
        digests: store.manifest
      };
    requireValue(q.signature === signature, 'Dateien geändert · neu vergleichen');
    const pages = [];
    for (const n of numbers) {
      const { stdout } = await promisify(execFile)(
        'pdftoppm',
        ['-png', '-f', String(n), '-l', String(n), '-scale-to', '1300', '-singlefile', pdf.path],
        { encoding: 'buffer', timeout: 30000, maxBuffer: 16000000, windowsHide: true }
      );
      const data = await sharp(stdout).webp({ quality: 90 }).toBuffer();
      const a = await store.take(root, 'preview-' + n + '.webp', 'photo', pdf, n, data);
      pages.push({ number: n, width: a.width, height: a.height, src: privateUrl(a.pair.fileId) });
    }
    for (const source of [pdf, csv, xml, inspection, targets])
      requireValue((await checksum(source.path)) === source.digest, 'Datei während Übernahme verändert');
    const { id, title, anchor, view, rows, definition } = i;
    const runtime = await store.take(
      root,
      'runtime.json',
      'runtime',
      inspection,
      undefined,
      Buffer.from(JSON.stringify({ id, title, anchor, view, rows, definition }))
    );
    const updated = await change(c, item, {
      ...d,
      ...counts,
      pageCount: pdf.spec.pages,
      pages: keys(pages),
      files: {
        ...d.files,
        pdf: pdf.pair,
        inspection: inspection.pair,
        runtime: runtime.pair,
        csv: csv.pair,
        xml: xml.pair,
        targets: targets.pair
      }
    });
    checkDomain(updated);
    await c.query('INSERT INTO approved_kits VALUES($1,$2,$3)', [
      item.id,
      updated.version,
      updated.draft
    ]);
    await reindex(c, updated);
    return { id: item.id, version: updated.version };
  });
}
