// Build the transition catalogue once. Studio never opens a website checkout at runtime.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const [root, out] = process.argv.slice(2);
assert.ok(root && out, 'catalog <website copy> <private output.json>');
const data = resolve(root, 'src/lib/server/data');
const read = (p: string) => JSON.parse(readFileSync(join(data, p), 'utf8'));
const digest = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');
type Page = {
  id: string;
  slugs: { de: string; en: string };
  anchors: string[];
  hero?: unknown;
  aliases: string[];
};
const pages: Page[] = read('pages/index.json').map((id: string) => {
  const p = read('pages/' + id + '.page.json');
  assert.equal(p.id, id);
  const anchors: string[] = [];
  function scan(blocks: any[]) {
    for (const s of blocks) {
      if (s.id) anchors.push(s.id);
      if (s.type === 'grid') for (const block of s.blocks) scan(block.sections);
    }
  }
  scan(p.sections);
  const video = p.sections.find((s: any) => s.type === 'hero')?.video;
  let hero;
  if (video) {
    const media = (v: any): any => (typeof v === 'string' ? v : { de: media(v.de), en: media(v.en) });
    const poster = media(video.poster);
    const hashes = [
      ...new Set<string>(typeof poster === 'string' ? [poster] : [poster.de, poster.en])
    ].map((path) => {
      assert.ok(/^\/[a-zA-Z0-9_./-]+$/.test(path) && !path.includes('..'));
      return digest(readFileSync(join(root, 'static', path)));
    });
    hero = { src: media(video.src), poster, hashes };
  }
  return { id, slugs: p.slugs, anchors, hero, aliases: [] };
});
const collection = pages.find((p) => p.id === 'brick-design')!;
for (const { id } of read('bricks/models.json'))
  pages.push({
    id,
    slugs: { de: collection.slugs.de + '/' + id, en: collection.slugs.en + '/' + id },
    anchors: [],
    aliases: []
  });
const hooks = readFileSync(join(root, 'src/hooks.server.ts'), 'utf8');
const previous = hooks.match(/const previousSlugs = new Map\(\[([\s\S]*?)\]\)/)?.[1];
assert.ok(previous, 'Missing URL history');
for (const [, from, to] of previous.matchAll(/\['([^']+)',\s*'([^']+)'\]/g)) {
  const targets = pages.filter((p) => Object.values(p.slugs).includes(to));
  assert.equal(targets.length, 1, from);
  targets[0].aliases.push(from);
}
const catalogue = {
  format: 1,
  pages,
  technical: ['api', 'media', '_app', 'go', 'search', 'suche', 'blog/feed.xml', 'sitemap.xml']
};
writeFileSync(out, JSON.stringify(catalogue, null, 2), { flag: 'wx', mode: 0o600 });
console.log(
  pages.length,
  'catalogue targets',
  pages.reduce((n, p) => n + p.aliases.length, 0),
  'aliases'
);
