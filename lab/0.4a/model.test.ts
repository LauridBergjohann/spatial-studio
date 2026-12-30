import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSections } from '@page-sections/core/validation';
import {
  article,
  day,
  newDay,
  night,
  second,
  catalog,
  publications,
  career,
  pair,
  parent,
  menu,
  additions,
  child,
  data,
  page,
  stages,
  scene,
  model1,
  model2
} from './examples.ts';
import { preview, consumers, type Release } from './preview.ts';
import { olderClient, read } from './schema.ts';

test('1 – replacing a single use preserves the comparison, other page and former release', () => {
  const first = preview(undefined, [article, second], catalog);
  const before = JSON.stringify(first);
  const next = preview(
    first,
    [{ ...article, rev: 2, cover: { ...article.cover, light: newDay } }],
    catalog
  );
  const locations = (r: Release, id: string) =>
    r.uses.filter((e) => e.relation === 'file' && e.target === id).map((e) => e.source + e.pointer);
  assert.deepEqual(locations(first, day.file), [
    'blog-harbour/cover/light',
    'blog-harbour/sections/0/a',
    'landing/cover/light'
  ]);
  assert.deepEqual(locations(next, day.file), ['blog-harbour/sections/0/a', 'landing/cover/light']);
  assert.deepEqual(locations(next, night.file), [
    'blog-harbour/cover/dark',
    'blog-harbour/sections/0/b'
  ]);
  assert.deepEqual(locations(next, newDay.file), ['blog-harbour/cover/light']);
  assert.deepEqual(data(next, 'landing'), data(first, 'landing'));
  assert.deepEqual(data(next, article.id), {
    title: article.id,
    links: [],
    cover: { light: '/media/day-2', dark: '/media/night', alt: 'Der Hafen' },
    sections: [{ id: 'light', type: 'comparison', a: '/media/day-1', b: '/media/night' }]
  });
  assert.throws(
    () =>
      preview(
        first,
        [{ ...second, rev: 2, cover: { ...second.cover, light: { ...newDay, media: 'night' } } }],
        catalog
      ),
    /landing\/cover\/light/
  );
  assert.equal(JSON.stringify(first), before);
});

test('2 – reciprocal link, localized anchored preview, moved publication and precise deletion error', () => {
  const r = preview(undefined, [career, publications], catalog);
  const expected = (href: string, preview: string) => ({
    title: 'career',
    links: [],
    sections: [{ type: 'timeline', id: 'jobs', events: [{ href, preview }] }]
  });
  assert.deepEqual(data(r, 'career'), expected('/de/profil/schriften#paper', '/media/paper-de'));
  assert.deepEqual(data(r, 'career', 'en'), expected('/en/profile/papers#paper', '/media/paper-en'));
  const move = { ...publications, rev: 2, paths: pair('buch', 'book') };
  const r2 = preview(r, [move], catalog);
  assert.deepEqual(data(r2, 'career'), expected('/de/buch#paper', '/media/paper-de'));
  assert.deepEqual(data(r2, 'career', 'en'), expected('/en/book#paper', '/media/paper-en'));
  assert.deepEqual(
    r2.members.find((d) => d.id === 'career'),
    r.members.find((d) => d.id === 'career')
  );
  assert.throws(
    () => preview(r, [{ ...move, sections: [] }], catalog),
    /career\/sections\/0\/events\/0 -> publications#paper/
  );
  assert.throws(() => preview(r, [{ ...move, title: pair('Buch', ' ') }], catalog), /en/);
  assert.throws(() => preview(undefined, [career], catalog), /Missing route publications/);
});

test('2b – recursive embeds and parent loops differ from ordinary links', () => {
  const a = page('a', [{ type: 'embed', id: 'part', target: 'b' }]);
  const b = page('b', [{ type: 'embed', id: 'part', target: 'a' }]);
  assert.throws(() => preview(undefined, [a, b], {}), /embed cycle/);
  assert.throws(
    () =>
      preview(
        undefined,
        [
          { ...a, parent: 'b' },
          { ...b, parent: 'a' }
        ],
        {}
      ),
    /parent cycle/
  );
  assert.throws(
    () => preview(undefined, [{ ...a, sections: [...a.sections, ...a.sections] }, b], {}),
    /Duplicate a section/
  );
});

test('3 – both paths and menu in one release, independently removable menu entry', () => {
  const first = preview(undefined, [parent, menu], {});
  assert.throws(() => preview(first, [additions[1]], {}), /Missing route dinghy/);
  const second = preview(first, additions, {});
  for (const lang of ['de', 'en'] as const) {
    const href = '/' + lang + '/' + child.paths[lang];
    assert.deepEqual(second.routes[href], { page: 'dinghy' });
    assert.deepEqual(data(second, 'nav', lang), [
      { href: '/' + lang + '/' + parent.paths[lang] },
      { href }
    ]);
    const hidden = preview(second, [{ ...menu, rev: 3 }], {});
    assert.deepEqual(data(hidden, 'nav', lang), data(first, 'nav', lang));
    assert.deepEqual(hidden.routes, second.routes);
  }
  assert.throws(() => preview(second, [menu], {}), /Revision conflict/);
});

test('3b – invalid candidate preserves all previous outputs and paths', () => {
  const active = preview(undefined, [parent, menu], {});
  const before = JSON.stringify(active);
  const alias = (from: string, to: string) => ({ from: pair(from), to: pair(to) });
  const redirects = (...rules: ReturnType<typeof alias>[]) => ({
    id: 'moved',
    rev: 1,
    format: 2,
    kind: 'redirects',
    rules
  });
  const attempt = (paths: ReturnType<typeof pair>) =>
    preview(active, [{ ...child, paths }, additions[1]], {});
  assert.throws(() => attempt(pair('frei', 'ships')), /Collision \/en\/ships/);
  for (const path of ['api/x', 'media/test', 'search', 'blog/feed'])
    assert.throws(() => attempt(pair(path)), /Reserved/);
  for (const path of ['blog/feed.xml', 'sitemap.xml', '../escape', 'x%2fy', '/abc', 'a//b'])
    assert.throws(() => attempt(pair(path)), /paths/);
  assert.throws(() => preview(active, [redirects(alias('ships', 'other'))], {}), /Collision/);
  assert.throws(
    () => preview(active, [redirects(alias('a', 'b'), alias('b', 'a'))], {}),
    /Redirect loop/
  );
  assert.throws(() => preview(active, [redirects(alias('a', 'b'))], {}), /Broken redirect/);
  const moved = preview(active, [redirects({ from: pair('old'), to: parent.paths })], {});
  assert.deepEqual(moved.routes['/de/old'], { redirect: '/de/schiffe' });
  assert.equal(JSON.stringify(active), before);
});

test('4 – shared VW T3, local pose, indirect consumers, complete and coherent file set', () => {
  const old = preview(undefined, stages, catalog);
  const moved = preview(old, [scene('desk', 9, 2)], catalog);
  assert.deepEqual(data(moved, 'garage'), data(old, 'garage'));
  assert.notDeepEqual(data(moved, 'desk'), data(old, 'desk'));
  const high = model1.files.high.file;
  assert.deepEqual(consumers(moved, high), ['home', 'workshop']);
  const updated = preview(moved, [model2], catalog);
  assert.deepEqual(consumers(updated, high), []);
  assert.deepEqual(consumers(updated, model2.files.high.file), ['home', 'workshop']);
  const { inspection, ...missing } = model2.files;
  assert.throws(() => preview(moved, [{ ...model2, files: missing }], catalog), /inspection/);
  assert.throws(
    () =>
      preview(moved, [model2], {
        ...catalog,
        [inspection.file]: { ...catalog[inspection.file], available: false }
      }),
    /van-files\/files\/inspection/
  );
  assert.throws(
    () => preview(moved, [{ ...model2, files: { ...model2.files, low: model1.files.low } }], catalog),
    /Mixed resource group/
  );
  assert.equal(Object.isFrozen(old.members[0]), true);
});

test('format 1 read is pure, new section uses the same document, old client fails safely', () => {
  const legacy = {
    id: 'log',
    format: 1,
    rev: 7,
    kind: 'page',
    title: pair('Log'),
    slugs: pair('buch', 'book'),
    sections: [{ type: 'heading', id: 'start', title: pair('Anfang', 'Start') }]
  };
  const bytes = JSON.stringify(legacy);
  const converted = read(legacy);
  assert.equal(converted.format, 2);
  const notice = { type: 'notice', id: 'hint', title: pair('Info'), required: false };
  const result = preview(
    undefined,
    [{ ...converted, rev: 8, sections: [...legacy.sections, notice] }],
    {}
  );
  const [heading, extra] = (data(result, 'log', 'en') as { sections: unknown[] }).sections;
  const known = olderClient(heading);
  assert.ok(known);
  assert.equal(known.title, 'Start');
  assert.deepEqual(validateSections([known]), []);
  assert.equal(olderClient(extra), null);
  assert.throws(() => olderClient({ ...notice, required: true }), /Incompatible/);
  assert.throws(() => olderClient({ type: 'newer', html: '<script>' }), /Incompatible/);
  assert.throws(() => read({ ...legacy, format: 99 }), /Unsupported/);
  assert.equal(JSON.stringify(legacy), bytes);
});
