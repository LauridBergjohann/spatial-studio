import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trans } from '../src/lib/content.ts';
import { domainSchema, keys, row, querySchema } from '../src/lib/domain.ts';
import { original, type Item } from '../src/lib/server/records.ts';
import { checkDomain } from '../src/lib/server/domain-store.ts';
const id = '00000000-0000-7000-8000-000000000001';
const base = { domainSpec: 1, title: trans('Bau', 'Build') };
test('typed editorial records keep codes and stable usage keys', () => {
  const collection = {
    ...base,
    domain: 'collection',
    introduction: base.title,
    cardSize: 'm',
    refs: [row(id)]
  };
  const out = domainSchema.parse(collection);
  assert.deepEqual(collection, out);
  assert.throws(() => domainSchema.parse({ ...collection, refs: [row(id), row(id)] }));
  assert.throws(() => domainSchema.parse({ ...collection, domainSpec: 2 }));
  const ref = {
    ...base,
    domain: 'reference',
    code: '0003b',
    url: 'https://example.test/',
    src: '/private/' + crypto.randomUUID(),
    alt: base.title
  };
  assert.deepEqual(domainSchema.parse(ref), ref);
  assert.throws(() => domainSchema.parse({ ...ref, code: 3 }));
  assert.throws(() => domainSchema.parse({ ...ref, url: 'file:///x' }));
  assert.throws(() => domainSchema.parse({ ...ref, other: 'extension' }));
  const [a, b] = keys([{ id: 1 }, { id: 1 }]);
  assert.notEqual(a._key, b._key);
  assert.throws(() => querySchema.parse({ name: 'series', limit: 2, order: 'rank' }));
});
test('catalogue witness survives model edits and does not include new models', () => {
  const basis = { id: 'legacy', aliases: [], anchors: [], slugs: trans('alt', 'old') };
  const item: Item = {
    id,
    version: 2,
    format: 2,
    kind: 'catalog',
    origin: 'catalog',
    source_key: 'legacy',
    draft: { basis, pageSpec: 1, title: base.title, domain: 'model' }
  };
  assert.equal(original(item), basis);
  item.draft.title = trans();
  assert.equal(original(item), basis);
  const designer = { ...item, kind: 'object' as const, draft: { ...base, domain: 'designer' } };
  assert.equal(checkDomain(designer).domain, 'designer');
  assert.throws(() => checkDomain({ ...designer, kind: 'menu' }));
  assert.notEqual(original({ ...item, kind: 'page' }), basis);
});
