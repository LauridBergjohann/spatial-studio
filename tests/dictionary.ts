import assert from 'node:assert/strict';
import { test } from 'node:test';
import { effective, errorFor, example, interpolate } from '../src/lib/website.ts';
test('Message parameters have exact multiplicity and no expression syntax', () => {
  for (const bad of [
    '',
    '{step}',
    '{step} {step} {total}',
    '{step}{total}{x}',
    '{step}{total}{}',
    '{a.b}'
  ])
    assert.ok(errorFor(bad, ['step', 'total']));
  assert.equal(errorFor('{total} / {step}', ['step', 'total']), '');
  assert.equal(example('Schritt {step} von {total}'), 'Schritt 2 von 5');
  assert.equal(interpolate('{title}', { title: '$& {title}' }), '$& {title}');
  assert.equal(errorFor('Lang '.repeat(500), []), '');
});
test('One title template, fixed exceptions, optional social image', () => {
  const g = { 'seo.template': 'Site | {title}', 'images.share': 'shared' };
  const item = { title: 'Overview', description: 'Original' };
  assert.equal(effective(item, g).seoTitle, 'Site | Overview');
  const manual = effective({ ...item, seoTitle: 'Own', hideSocial: true }, g);
  assert.equal(manual.seoTitle, 'Own');
  assert.equal(manual.socialImage, null);
  assert.equal(effective(item, g).socialImage, 'shared');
});
