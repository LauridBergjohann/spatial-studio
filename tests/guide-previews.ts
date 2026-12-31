// Independently render the selected pages of each source PDF and compare with its WebP set.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import sharp from 'sharp';
import type { Fields } from '../src/lib/content.ts';

const directory = resolve('../bergjohann-com-studio-test');
const docs = JSON.parse(await readFile(join(directory, 'src/lib/bricks/documents.json'), 'utf8'));
const path = (src: string) => {
  assert.match(src, /^\/assets\/assembly\/[\w./-]+$/);
  assert.ok(!src.includes('..'));
  return join(directory, 'static', src);
};
const pixels = (source: string | Buffer) =>
  sharp(source)
    .flatten({ background: 'white' })
    .resize(128, 96, { fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer();
let count = 0;
let worst = 0;
for (const doc of Object.values(docs) as Fields[]) {
  const previews = await Promise.all(doc.pages.map((v: Fields) => pixels(path(v.src))));
  for (const [i, page] of doc.pages.entries()) {
    const n = String(page.number);
    const { stdout } = await promisify(execFile)(
      'pdftoppm',
      ['-png', '-f', n, '-l', n, '-scale-to', '420', '-singlefile', path(doc.href)],
      { encoding: 'buffer', timeout: 30000, maxBuffer: 2000000, windowsHide: true }
    );
    const raster = await pixels(stdout);
    const scores = previews.map(
      (preview) =>
        raster.reduce((sum, value, j) => sum + Math.abs(value - preview[j]), 0) / raster.length
    );
    assert.equal(scores.indexOf(Math.min(...scores)), i, 'page ' + n);
    assert.ok(scores[i] < 12, 'page ' + n + ' · mean difference ' + scores[i]);
    worst = Math.max(worst, scores[i]);
    count++;
  }
}
assert.equal(count, 42);
console.log(count, 'preview pages matched, maximum mean absolute grayscale error', worst);
