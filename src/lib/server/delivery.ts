import { json } from '@sveltejs/kit';

import { reader } from './db.ts';

// Rebind local file endpoints on read after restoring a sealed release on a different port.
export function deliveryJson(payload: unknown) {
  function localFiles(obj: unknown) {
    if (!obj || typeof obj !== 'object') return;
    for (const [field, value] of Object.entries(obj)) {
      if (typeof value === 'object') localFiles(value);
      else if (typeof value === 'string' && ['src', 'srcDark', 'poster'].includes(field)) {
        const path =
          /^http:\/\/127\.0\.0\.1:\d{4,5}(\/media\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(
            value
          )?.[1];
        if (path) (obj as Record<string, unknown>)[field] = process.env.ORIGIN + path;
      }
    }
  }
  localFiles(payload);
  return json(payload);
}

export async function deliver(url: URL, slug?: string) {
  const locales = url.searchParams.getAll('locale');
  if (locales.length !== 1 || !['de', 'en'].includes(locales[0]))
    return json({ error: 'invalid_locale' }, { status: 400 });
  if (slug === undefined) {
    const search = url.searchParams.get('view') === 'search';
    const rows = await reader.query(
      `SELECT post - 'sections' AS teaser, image_mime, CASE WHEN $2 THEN search_body END AS body
       FROM delivery_posts WHERE locale=$1 AND article_date <= now()
       ORDER BY article_date DESC,post->>'id' COLLATE "C"`,
      [locales[0], search]
    );
    return deliveryJson({
      posts: rows.rows.map(({ teaser, image_mime, body }) => ({
        ...teaser,
        imageMime: image_mime,
        ...(search ? { body } : {})
      }))
    });
  }
  if (url.searchParams.get('view') === 'page') {
    const rows = (
      await reader.query(
        `SELECT CASE WHEN slug=$2 THEN post ELSE post-'sections' END AS body,image_mime FROM delivery_articles
    WHERE locale=$1 AND article_date<=now() ORDER BY article_date DESC,post->>'id' COLLATE "C"`,
        [locales[0], slug]
      )
    ).rows;
    const page = rows.find((p) => p.body.slug === slug);
    if (!page) return json({ error: 'not_found' }, { status: 404 });
    return deliveryJson({
      article: { ...page.body, imageMime: page.image_mime },
      posts: rows.map(({ body: { sections, ...fields }, image_mime }) => ({
        ...fields,
        imageMime: image_mime
      }))
    });
  }
  const row = await reader.query(
    'SELECT post,image_mime FROM delivery_posts WHERE locale=$1 AND slug=$2 AND article_date <= now()',
    [locales[0], slug]
  );
  return row.rowCount
    ? deliveryJson({ ...row.rows[0].post, imageMime: row.rows[0].image_mime })
    : json({ error: 'not_found' }, { status: 404 });
}
