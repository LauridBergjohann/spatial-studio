import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trans } from '../src/lib/content.ts';
import { selectModels, listChanges } from '../src/lib/model-query.ts';
const id = (n: number) => '00000000-0000-7000-8000-' + String(n).padStart(12, '0');
const sample = (n: number) => ({
  id: id(n),
  title: trans('Teil ' + n, 'No ' + (1000 - n)),
  rank: Math.floor(n / 2),
  seriesId: id(n % 3),
  designerId: id(n % 2),
  age: n % 16
});
const models = Array.from({ length: 1000 }, (_, i) => sample(i));
const q = { name: 'overview', order: 'rank', limit: 2 };
test('named lists: ties, boundaries, filters, languages, empty selection and compact differences', () => {
  const start = performance.now();
  const get = (pool = models) => selectModels(pool, 'de', q);
  const first = get(models.slice().reverse());
  assert.deepEqual(first, models.slice(0, 2));
  assert.deepEqual(get([]), []);
  const next = get(models.slice(1));
  assert.deepEqual(next, models.slice(1, 3));
  assert.deepEqual(
    listChanges({ models: first }, { models: next }).map((x) => [x.from, x.to]),
    [
      [1, null],
      [2, 1],
      [null, 2]
    ]
  );
  assert.equal(selectModels(models, 'en', { ...q, order: 'title' })[0].id, id(999));
  assert.equal(selectModels(models, 'de', { ...q, order: 'title' })[0].id, id(0));
  assert.equal(selectModels(models, 'en', { ...q, name: 'series', seriesId: id(2) })[0].id, id(2));
  assert.deepEqual(selectModels(models, 'en', { ...q, name: 'series', seriesId: id(1002) }), []);
  assert.throws(() => selectModels(models, 'de', { ...q, limit: 0 }));
  console.log('1000 items, ms', Math.round(performance.now() - start));
});
test('recommendations are directed, bounded, exclude self and reject duplicate overrides', () => {
  const [a, b] = models;
  const pick = (own: typeof a, fixed: typeof models) =>
    selectModels(models, 'de', { ...q, name: 'similar' }, own, fixed);
  assert.equal(pick(a, [b])[0], b);
  assert.equal(pick(b, [a])[0], a);
  assert.throws(() => pick(a, [a]));
  assert.throws(() => pick(a, [b, b]));
  assert.ok(!pick(a, []).includes(a));
});
