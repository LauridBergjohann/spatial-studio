import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slotError, slots } from '../src/lib/slots.ts';
import { samples } from './samples.ts';
import { copySection, clone, translated } from '../src/lib/document.ts';
import { resolveSections, locales } from '../src/lib/content.ts';
import { delivery, type Usage } from '../src/lib/server/posts.ts';
const id = crypto.randomUUID();
for (const s of samples(id))
  test(s.type + ' · create, copy, reorder, edit, reopen, reject and project', () => {
    const rows = clone([s, copySection(s, 'doc')].reverse());
    const before = rows.pop();
    translated(rows[0], 'title', 'de', 'Ergänzung');
    assert.deepEqual(before, s);
    for (const l of locales) {
      const use: Usage[] = [];
      const data = resolveSections(rows, l, true, true);
      const result = delivery(
        data,
        'section[]',
        '/sections',
        new Map([[id, { mime: 'image/webp', media_id: id, width: 100, height: 80 } as any]]),
        use
      );
      assert.equal(result[0].title, l === 'de' ? 'Ergänzung' : (s.title as { en: string }).en);
      assert.ok(!JSON.stringify(result).includes('_key'));
      assert.throws(() => resolveSections([{ ...s, id: '!' } as any], l, true, true));
      if (s.type === 'code') assert.equal(result[0].code, s.code);
      if (s.type === 'mediaGrid') assert.equal(use.length, 3);
      if (s.type === 'carousel') assert.equal(result[0].initialItemKey, s.list[1].itemKey);
    }
  });

test('technical templates reject missing or displaced roles and reserved anchors', () => {
  for (const id of Object.keys(slots)) assert.ok(slotError(id, []));
  const start = [
    { id: 'desk', type: 'heading' },
    { id: 'welcome', type: 'heading' }
  ];
  assert.equal(slotError('home', start), '');
  assert.ok(slotError('home', start.reverse()));
  const intro = { type: 'richText', id: 'brick-design-intro' };
  assert.equal(slotError('brick-design', [intro]), '');
  assert.ok(slotError('brick-design', [intro, { type: 'code', id: 'brick-builds' }]));
  assert.ok(
    slotError('model-making', [
      { id: 'model-making-intro', type: 'heading' },
      { id: 'model-topics', type: 'cardGrid', list: [] }
    ])
  );
});
