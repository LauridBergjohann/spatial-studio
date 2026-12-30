// Read-only local integration. No website data is required for test:catalogue.
import { resolve } from 'node:path';
import { realpathSync, readFileSync, readdirSync } from 'node:fs';
import { validateSections } from '@page-sections/core/validation';
import assert from 'node:assert/strict';
import { output } from '../src/lib/catalogue.ts';
import { translated, clone } from '../src/lib/document.ts';
import { localize, locales, type Fields } from '../src/lib/content.ts';
const web = realpathSync('../bergjohann-com-studio-test');
assert.equal(web, resolve('../bergjohann-com-studio-test'));
const counts: Fields = {};
let documents = 0;
function linkStandIn(v: any, k = ''): any {
  if (k === 'href') return '#test';
  if (!v || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => linkStandIn(x));
  return Object.fromEntries(Object.entries(v).map(([key, x]) => [key, linkStandIn(x, key)]));
}
function check(rows: Fields[]) {
  for (const row of rows) {
    counts[row.type] = (counts[row.type] ?? 0) + 1;
    const saved = clone(row);
    for (const l of locales) {
      const other = l === 'de' ? 'en' : 'de';
      const localized = linkStandIn(localize(row, l));
      assert.deepEqual(validateSections([localized]), []);
      assert.deepEqual(output(localized, 'section'), localized);
      const updated = clone(row);
      translated(updated, 'title', l, 'Test');
      assert.deepEqual(localize(updated, other), localize(row, other));
      assert.deepEqual(localize(clone(updated), l), { ...localize(row, l), title: 'Test' });
    }
    assert.deepEqual(row, saved);
    if (row.type === 'grid') for (const block of row.blocks) check(block.sections);
  }
}
for (const group of ['pages', 'blog']) {
  const root = resolve(web, 'src/lib/server/data', group);
  for (const name of readdirSync(root).filter((n) =>
    group === 'pages' ? n.endsWith('.page.json') : /^blog-.*\.json$/.test(n)
  )) {
    const file = resolve(root, name);
    assert.equal(realpathSync(file), file);
    const source = JSON.parse(readFileSync(file, 'utf8'));
    documents++;
    check(source.sections);
  }
}
assert.ok(documents > 0);
console.log({ documents, counts });
