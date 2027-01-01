import { reader } from '#lib/server/db.js';
export async function load() {
  const { rows } = await reader.query(
    `SELECT type_id AS "typeId",id AS "entryId", payload->>'typeName' AS name,payload->>'title' AS title,locale FROM delivery_collections ORDER BY (payload->>'typeVersion')::int,name,title,id`
  );
  const posts = await reader.query(
    'SELECT slug,locale FROM delivery_posts WHERE article_date<=now() ORDER BY article_date DESC'
  );
  const pages = await reader.query(
    `SELECT locale, path, payload->>'id' AS id, payload->>'title' AS title, payload->>'template' = 'model' AS model
     FROM delivery_pages WHERE kind IN ('catalog','page') AND path IS NOT NULL ORDER BY locale,path`
  );
  return {
    pages: pages.rows as { locale: string; path: string; id: string; title: string; model: boolean }[],
    entries: rows as { typeId: string; entryId: string; name: string; title: string; locale: string }[],
    posts: posts.rows as { slug: string; locale: string }[]
  };
}
