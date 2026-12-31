import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromBlocks, toBlocks } from '../src/lib/prose.ts';
import { changeRows, paragraph, writeIntro, readIntro } from '../src/lib/flows.ts';
import { localize, trans, type Fields } from '../src/lib/content.ts';

test('Flow preserves extension data, stable keys, list grouping, links and whitespace', () => {
  const rows = [
    {
      type: 'paragraph',
      variant: 'lead',
      _key: 'a',
      newer: true,
      text: [
        { type: 'text', text: ' Hello ' },
        {
          type: 'link',
          text: 'name',
          href: {
            targetId: 'x',
            query: [
              ['tag', 'a'],
              ['tag', 'b']
            ]
          },
          labelMode: 'auto',
          foo: 'a'
        },
        { type: 'break' },
        { type: 'strong', text: ' B' },
        { type: 'emphasis', text: 'i' },
        { type: 'code', text: ' x ' },
        { type: 'future', text: 'value', ext: 42 }
      ]
    },
    { type: 'list', ordered: true, _key: 'b', items: ['one', 'two'] },
    { type: 'list', items: [[{ type: 'text', text: '3' }]] },
    paragraph('')
  ];
  assert.deepEqual(toBlocks(fromBlocks(rows)), rows);
  assert.throws(() => fromBlocks([{ type: 'panel' }]));
});
test('Structural changes affect only the edited language', () => {
  const row: Fields = {
    blocks: [
      { text: trans('Eins', 'One'), type: 'paragraph', _key: 'a' },
      { type: 'panel', blocks: [paragraph(trans('Zwei', 'Two'))] }
    ]
  };
  const before = localize(row, 'en');
  changeRows(row, 'de', false, 0, 1, [{ ...paragraph('A'), _key: 'a' }]);
  assert.ok(Array.isArray(row.blocks));
  assert.deepEqual(localize(row, 'en'), before);
  changeRows(row, 'de', false, 0, 1, [paragraph('A'), paragraph('B')]);
  assert.deepEqual(localize(row, 'en'), before);
  assert.equal(localize(row, 'de').blocks.length, 3);
  changeRows(row, 'en', false, 0, 1, [paragraph('C')]);
  assert.equal(localize(row, 'de').blocks[0].text, 'A');
});
test('Plain introductions and descriptions promote on the first rich edit', () => {
  const x: Fields = { introduction: trans('warm', 'gentle'), description: 'cold' };
  for (const desc of [false, true]) {
    const k = desc ? 'description' : 'introduction';
    const sibling = readIntro(x, 'en', desc);
    writeIntro(x, 'de', desc, [paragraph('Neu')]);
    assert.equal(x[k].de, 'Neu');
    const rows = [paragraph([{ type: 'code', text: 'Neu' }])];
    writeIntro(x, 'de', desc, rows);
    assert.deepEqual(readIntro(x, 'de', desc), rows);
    assert.deepEqual(readIntro(x, 'en', desc), sibling);
    if (!desc) assert.equal(x.introduction, undefined);
  }
});
