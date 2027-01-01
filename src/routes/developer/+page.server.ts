import { reader } from '#lib/server/db.js';
export async function load() {
  const { rows } = await reader.query(
    `SELECT type_id AS "typeId",id AS "entryId", payload->>'typeName' AS name,payload->>'title' AS title,locale FROM delivery_collections ORDER BY (payload->>'typeVersion')::int,name,title,id`
  );
  const posts = await reader.query(
    'SELECT slug,locale FROM delivery_posts WHERE article_date<=now() ORDER BY article_date DESC'
  );
  return {
    entries: rows as { typeId: string; entryId: string; name: string; title: string; locale: string }[],
    posts: posts.rows as { slug: string; locale: string }[]
  };
}
