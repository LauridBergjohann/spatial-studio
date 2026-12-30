import { saveBlog } from '../src/lib/server/publication.ts';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { db, transaction } from '../src/lib/server/db.ts';
import { storeImage } from '../src/lib/server/media.ts';
import { parseDraft, privateUrl, trans, resolvePost, locales } from '../src/lib/content.ts';

const root = process.argv[2];
const names = ['day', 'night'];
const file = (name: string) => '/assets/home/' + name + '.webp';
function sample() {
  const image = { src: file('day'), alt: trans('Heller Himmel', 'Bright sky'), width: 960, height: 420 };
  return {
    id: 'blog-demo',
    title: trans('Lichtwechsel', 'Changing light'),
    description: trans('Zwei Farben im Vergleich.', 'Comparing two colours.'),
    publishedAt: '2026-10-25T10:00:00+01:00',
    slugs: trans('blog/lichtwechsel', 'blog/changing-light'),
    image: { ...image, srcDark: file('night') },
    tags: ['design'],
    sections: [
      {
        id: 'intro',
        type: 'richText',
        title: trans('Einleitung', 'Introduction'),
        blocks: [
          {
            type: 'paragraph',
            variant: 'lead',
            text: trans('Ziehe den Regler über den Himmel.', 'Drag the slider across the sky.')
          }
        ]
      },
      {
        id: 'sky',
        type: 'comparison',
        title: trans('Farben', 'Colours'),
        comparison: {
          a: { label: trans('Tag', 'Day'), image },
          b: {
            label: trans('Nacht', 'Night'),
            image: { ...image, src: file('night'), alt: trans('Dunkler Himmel', 'Dark sky') }
          },
          description: trans('Tag und Nacht', 'Day and night'),
          unavailable: trans('Bild fehlt', 'Image missing'),
          mode: 'slider',
          position: 50
        }
      }
    ]
  };
}
try {
  await transaction(async (client) => {
    const id = root ? 'blog-relaunch' : 'blog-demo';
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [id]);
    if ((await client.query('SELECT 1 FROM documents WHERE id=$1', [id])).rowCount) {
      console.log(id + ' bereits vorhanden. Unverändert.');
      return;
    }
    let raw = root
      ? await readFile(join(root, 'src/lib/server/data/blog/blog-relaunch.json'), 'utf8')
      : JSON.stringify(sample());
    for (const name of names) {
      const data = root
        ? await readFile(join(root, 'static', file(name)))
        : await sharp({
            create: {
              width: 960,
              height: 420,
              channels: 3,
              background: name === 'day' ? '#86d2e8' : '#142654'
            }
          })
            .webp()
            .toBuffer();
      const asset = await storeImage(data, name + '.webp', client);
      raw = raw.replaceAll(JSON.stringify(file(name)), JSON.stringify(privateUrl(asset.id)));
    }
    const draft = parseDraft(JSON.parse(raw));
    if (draft.id !== id) throw new Error('Unerwartete Beitrags-ID');
    for (const lang of locales) resolvePost(draft, lang);
    await client.query('INSERT INTO documents (id,draft) VALUES ($1,$2)', [id, draft]);
    await saveBlog(client, draft, 1);
    console.log(id + ' als Entwurf importiert · ' + draft.sections.length + ' Sections · 2 Bilder');
  });
} finally {
  await db.end();
}
