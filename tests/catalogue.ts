import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogue, createSection, entry, output } from '../src/lib/catalogue.ts';
import { copySection, translated } from '../src/lib/document.ts';
import { localize, trans, resolveSections, type Fields } from '../src/lib/content.ts';
import { sectionKeys } from '../src/lib/section-keys.ts';
test('A single-language edit preserves neutral text, inline arrays and absent options', () => {
  const row: Fields = {
    title: 'Neutral',
    items: [{ type: 'strong', text: 'Value' }],
    flag: false,
    position: 0,
    headline: '',
    extra: { field: 'kept' }
  };
  const original = structuredClone(row);
  translated(row, 'title', 'de', 'Name');
  assert.deepEqual({...row}, { ...original, title: { de: 'Name', en: 'Neutral' } });
  translated(row, 'items', 'en', [{ type: 'strong', text: 'New' }]);
  assert.deepEqual(row.items.de, original.items);
  assert.equal(row.items.en[0].text, 'New');
});
test('All built-in types have an independent initial value and bilingual names', () => {
  assert.equal(Object.keys(catalogue).length, 16);
  for (const [type, meta] of Object.entries(catalogue)) {
    const a = createSection(type),
      b = createSection(type);
    assert.ok(meta.label.de && meta.label.en && meta.version && meta.about && meta.fields.title);
    assert.notEqual(a.id, b.id);
    assert.notEqual(a._key, b._key);
    assert.notEqual(a.title, b.title);
    assert.equal(a.type, type);
  }
});
test('Editorial identity survives reordering and remains private', () => {
  const s = createSection('richText');
  s.aliases = ['old'];
  s.extra = { src: 'not-used', href: 'private' };
  s.blocks[0].text = {
    de: [{ type: 'link', text: 'Titel', href: { type: 'internal', targetId: 'doc', anchor: 'old' } }],
    en: 'Title'
  };
  const copy = copySection(s, 'doc');
  assert.notEqual(copy.id, s.id);
  assert.ok(!copy.aliases);
  assert.equal(copy.blocks[0].text.de[0].href.anchor, copy.id);
  const rows = [copy, s];
  const keys = rows.map((x) => x._key);
  sectionKeys(rows.reverse());
  assert.deepEqual(
    rows.map((x) => x._key),
    keys.reverse()
  );
  const publicValue = output(localize(s, 'en'), 'section');
  assert.ok(!publicValue._key && !publicValue.extra && !publicValue.blocks[0]._key);
  assert.equal(publicValue.blocks[0].text, 'Title');
  assert.equal(s.extra.src, 'not-used');
});
test('Unknown types fail closed and unused local metadata cannot create media roles', () => {
  const unknown = { type: 'not-registered', id: 'other', title: trans('Extra', 'Extra') };
  assert.equal(entry(unknown.type), undefined);
  assert.throws(() => resolveSections([unknown], 'de'));
  const s = createSection('richText');
  s.image = { src: 'ignored' };
  s.blocks[0].text = trans('Zeile', 'Line');
  const uses: string[] = [];
  const result = output(localize(s, 'de'), 'section', '', (kind, value, path) => {
    if (kind === 'photo') uses.push(path);
    return value;
  });
  assert.deepEqual(uses, []);
  assert.ok(!result.image);
  const v: Fields = {
    kind: 'document',
    image: { src: 'ignored' },
    document: { pages: [{ src: 'preview', width: 40, height: 50 }], label: 'Pages', source: 'private' }
  };
  assert.deepEqual(output(v, 'media'), {
    kind: 'document',
    document: { pages: v.document.pages, label: 'Pages' }
  });
});
