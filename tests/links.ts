import assert from 'node:assert/strict';
import { transaction, db } from '../src/lib/server/db.ts';
import { identity, canonicalLinks, draftLookup } from '../src/lib/server/records.ts';
import { prepare, preview } from '../src/lib/server/publication.ts';
import { parseLink } from '../src/lib/routes.ts';
import { trans, locales, type Fields } from '../src/lib/content.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const rollback = Error('end of transaction');
try {
  await transaction(async (c) => {
    const parent = (
      await c.query("SELECT * FROM content_items WHERE kind='catalog' AND draft->>'template'='standard'")
    ).rows[0];
    const gen = (key: string) =>
      identity(c, 'page', key, {
        pageSpec: 1,
        template: 'standard',
        position: { parentId: parent.id, slug: trans(key, key) },
        title: trans('Versuch ' + key, 'Trial ' + key),
        description: trans('Beispiel', 'Example'),
        sections: [
          { type: 'richText', id: 'intro', aliases: ['legacy'], title: trans('Oben', 'Top'), blocks: [] }
        ]
      });
    const x = await gen('source'),
      y = await gen('target');
    const index = await draftLookup(c);
    for (const l of locales) {
      const path = '/' + l + '/' + index.paths.get(y.id)![l];
      const ref = {
        type: 'internal',
        targetId: y.id,
        anchor: 'legacy',
        query: [
          ['a', '1'],
          ['a', '2']
        ]
      };
      for (const link of [
        path + '?a=1&a=2#legacy',
        'https://bergjohann.com' + path + '?a=1&a=2#legacy',
        { pageId: 'target', sectionId: 'legacy', query: 'a=1&a=2' },
        { target: y.id, anchor: 'legacy', query: { a: ['1', '2'] } }
      ])
        assert.deepEqual(parseLink(link, index, l, x.id), ref);
      assert.deepEqual(parseLink('#intro', index, l, x.id), {
        type: 'internal',
        targetId: x.id,
        anchor: 'intro'
      });
      for (const v of [
        'https://bergjohann.com.example.org/test',
        'mailto:text@example.invalid',
        'tel:+1234'
      ])
        assert.equal(parseLink(v, index, l, x.id), v);
      for (const v of [
        'data:test',
        'javascript:void(0)',
        '//example.org',
        'https://' + 'example.invalid' + '@' + 'bergjohann.com' + path
      ])
        assert.throws(() => parseLink(v, index, l, x.id));
    }
    const selection = [];
    for (const [a, b] of [
      [x, y],
      [y, x]
    ]) {
      const d = a.draft;
      const target = '/de/' + index.paths.get(b.id)!.de + '?a=1&a=2#legacy';
      d.sections[0].blocks.push({
        type: 'paragraph',
        text: [
          { type: 'link', href: target, labelMode: 'auto', text: 'Titel' },
          { type: 'strong', text: ' + ' },
          { type: 'link', href: target, text: 'Original' }
        ]
      });
      await c.query('UPDATE content_items SET version=2,draft=$2 WHERE id=$1', [
        a.id,
        canonicalLinks(d, a.id, index)
      ]);
      selection.push({ id: a.id, version: 2 });
    }
    const r = await preview(c, await prepare(c, selection));
    for (const l of locales) {
      const row = r.outputs.find((o: Fields) => o.locale === l && o.document_id === x.id);
      const [a, strong, b] = row.payload.sections[0].blocks[0].text;
      assert.equal(a.text, y.draft.title[l]);
      assert.equal(strong.type, 'strong');
      assert.equal(b.text, 'Original');
      assert.equal(a.href, '/' + l + '/' + index.paths.get(y.id)![l] + '?a=1&a=2#intro');
      assert.equal(a.href, b.href);
      assert.ok(!a.labelMode);
    }
    console.log('PASS links, old shapes, aliases, host, query, cycle of text links and per-use labels');
    throw rollback;
  });
} catch (e) {
  if (e !== rollback) throw e;
} finally {
  await db.end();
}
