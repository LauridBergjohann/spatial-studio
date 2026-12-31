import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { reader } from '../src/lib/server/db.ts';
import { localize, locales, type Fields } from '../src/lib/content.ts';
const web = realpathSync('../bergjohann-com-studio-test');
assert.equal(web, resolve('../bergjohann-com-studio-test'));
function json(file: string) {
  return JSON.parse(readFileSync(join(web, 'src/lib', file + '.json'), 'utf8'));
}
const data = (k: string) => json('server/data/bricks/' + k);
const models: Fields[] = data('models'),
  refs = data('references'),
  groups = data('collections'),
  scene = data('preview');
const guides: Fields[] = Object.values(json('bricks/documents'));
const credits = json('bricks/brick-authors');
const hashes = new Map<string, string>();
try {
  const assets = new Map(
    (await reader.query('select id,digest from delivery_images')).rows.map((a) => [a.id, a.digest])
  );
  function file(source: string, url: string) {
    assert.ok(source.startsWith('/assets/') && !source.includes('..'));
    if (!hashes.has(source))
      hashes.set(
        source,
        createHash('sha256')
          .update(readFileSync(join(web, 'static', source)))
          .digest('hex')
      );
    assert.equal(assets.get(new URL(url).pathname.split('/').pop()!), hashes.get(source), source);
  }
  function picture(src: Fields, output: Fields) {
    file(src.src, output.src);
    assert.equal(output.alt, src.alt);
    for (const key of ['id', 'label', 'width', 'height', 'fit'])
      if (src[key]) assert.equal(output[key], src[key]);
    if (src.thumbnail) file(src.thumbnail, output.thumbnail);
    if (output.small)
      file(src.src.replace(/\.webp$/, '-' + (src.width === 1962 ? 1200 : 800) + '.webp'), output.small);
  }
  for (const l of locales) {
    const pages = (
      await reader.query(
        "select payload from delivery_pages where locale=$1 and (payload ? 'models' or payload ? 'model')",
        [l]
      )
    ).rows.map((v) => v.payload);
    const grid = pages.find((p) => p.models).models;
    assert.deepEqual(
      grid.map((v: Fields) => v.id),
      models.map((v) => v.id)
    );
    for (const [i, raw] of models.entries()) {
      const m = localize(raw, l),
        p = pages.find((v) => v.id === m.id),
        d = p.model;
      assert.equal(d.href, grid[i].href);
      assert.equal(d.href, '/' + l + '/' + p.slug);
      for (const k of [
        'name',
        'description',
        'steps',
        'bricks',
        'designer',
        'age',
        'series',
        'assemblyView'
      ])
        assert.deepEqual(d[k], k === 'series' && m[k] === null ? undefined : m[k], k);
      assert.deepEqual(d.authors, credits);
      assert.deepEqual(
        d.related.map((v: Fields) => v.id),
        m.related
      );
      assert.deepEqual(d.base.environmentOptions, m.base.environmentOptions);
      file(m.base.fallbackImage, d.image);
      file(scene[m.id].url, d.scene.url);
      for (const k of ['low', 'high']) file(m.base.geometry[k].url, d.base.geometry[k].url);
      for (const k of ['csv', 'xml', 'pdf']) file(m.downloads[k], d.downloads[k]);
      const doc = guides.find((v) => v.href === m.downloads.pdf)!;
      assert.equal(d.guide.count, doc.count);
      assert.equal(d.guide.title, doc.title);
      assert.deepEqual(
        d.guide.pages.map((v: Fields) => v.number),
        doc.pages.map((v: Fields) => v.number)
      );
      doc.pages.forEach((v: Fields, j: number) => file(v.src, d.guide.pages[j].src));
      const source = m.editorial,
        story = d.editorial;
      assert.equal(story.headline, source.headline);
      assert.deepEqual(story.paragraphs, source.paragraphs ?? []);
      if (source.panorama) picture(source.panorama, story.panorama);
      picture(source.included.image, story.included.image);
      assert.deepEqual(story.included.items, source.included.items);
      assert.equal(story.articles.length, source.articles.length);
      source.articles.forEach((v: Fields, j: number) => {
        const a = story.articles[j];
        for (const k of ['id', 'headline', 'text']) assert.equal(a[k], v[k]);
        picture(v.image, a.image);
      });
      assert.equal(d.media.length, m.media.length);
      m.media.forEach((v: Fields, j: number) => picture(v, d.media[j]));
      assert.equal(d.collections.length, m.collections.length);
      m.collections.forEach((u: Fields, j: number) => {
        const c = d.collections[j];
        const g = localize(groups[u.id], l);
        for (const k of ['title', 'introduction', 'cardSize']) assert.equal(c[k], g[k]);
        assert.deepEqual(
          c.list.map((v: Fields) => v.id),
          u.refs
        );
        for (const r of c.list) {
          const ref = localize(refs[r.id], l);
          assert.equal(r.title, ref.title);
          assert.equal(r.href, ref.href);
          file(ref.src, r.image.src);
        }
      });
    }
    console.log(
      l,
      grid.length,
      'model pages, texts, images, scene assignments, file roles, references and all orders'
    );
  }
  console.log(hashes.size, 'source paths verified by hash');
} finally {
  await reader.end();
}
