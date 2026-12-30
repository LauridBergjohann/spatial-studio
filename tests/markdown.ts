import assert from 'node:assert/strict';
import { markdown } from '../src/lib/server/markdown.ts';
const before =
  '  [Titel](/de/a?a=1&a=2#x "Text")  \r\n\r\n`[Titel](/de/a?a=1&a=2#x)`\n\n> [Ziel](/de/b)   /de/b\n\n~~~md\n[Ziel](/de/b)\n~~~';
const urls: string[] = [];
assert.equal(
  markdown(before, (u) => {
    urls.push(u);
    return u.replace('/de/', '/en/');
  }),
  before.replace('/de/a', '/en/a').replace('/de/b', '/en/b')
);
assert.deepEqual(urls, ['/de/a?a=1&a=2#x', '/de/b']);
assert.throws(() => markdown('![x](https://example.invalid/p.png)', (u) => u));
console.log('Markdown token boundaries, code, spacing, quotes and queries OK');
