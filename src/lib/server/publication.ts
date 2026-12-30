import { isDeepStrictEqual } from 'node:util';
import { searchBody } from './search-body.ts';
import { extractSectionText } from '@page-sections/core';
import type { PoolClient } from 'pg';
import {
  ContentError,
  locales,
  resolvePost,
  mediaPattern,
  type Draft,
  type Fields
} from '../content.ts';
import { bytes, type Stored } from './media.ts';

// Unknown fields survive in the draft and revision only.
const publicKeys = new Set(
  'id type title headline eyebrow introduction introductionContent reading headingLevel headingSize headingAlign background color size layout spacing divider variant body format blocks items ordered name lines actions tone label href quantity description text image src srcDark alt width height aspect objectPosition objectFit sizes imageSide media kind content mediaSide mediaWidth align bleed comparison a b unavailable mode position caption code language filename lineNumbers highlightLines wrap textBackground composition'.split(
    ' '
  )
);
function project(obj: any): any {
  if (Array.isArray(obj)) return obj.map(project);
  if (!obj || typeof obj !== 'object') return obj;
  return Object.fromEntries(
    Object.entries(obj)
      .filter(([k]) => publicKeys.has(k))
      .map(([k, v]) => [k, project(v)])
  );
}

export async function publish(client: PoolClient, draft: Draft, version: number) {
  const checked = new Map<string, Stored>();
  async function prepare(obj: Fields, path: string) {
    for (const [key, value] of Object.entries(obj)) {
      if (value && typeof value === 'object') await prepare(value, path + '.' + key);
      if (key !== 'src' && key !== 'srcDark') continue;
      const id = mediaPattern.exec(value)?.[1];
      if (!id) throw new ContentError(path + ' · Ungültiges Bild');
      let asset = checked.get(id);
      if (!asset) {
        asset = (await client.query<Stored>('SELECT * FROM assets WHERE id=$1', [id])).rows[0];
        if (!asset) throw new ContentError(path + ' · Unbekanntes Bild');
        try {
          await bytes(asset);
        } catch {
          throw new ContentError(path + ' · Datei fehlt oder ist beschädigt. Bitte Bild ersetzen.');
        }
        checked.set(id, asset);
      }
      if (key === 'src') {
        obj.width = asset.width;
        obj.height = asset.height;
      }
      obj[key] = process.env.ORIGIN + '/media/' + id;
    }
  }
  const posts = locales.map((lang) => {
    const post = resolvePost(draft, lang);
    const words =
      extractSectionText(post.sections, { code: true }).match(/[\p{L}\p{N}]+(?:[.’'-][\p{L}\p{N}]+)*/gu)
        ?.length ?? 0;
    return {
      ...post,
      minutes: Math.max(1, Math.ceil(words / 200)),
      slugs: { de: draft.slugs.de, en: draft.slugs.en }
    };
  });
  for (const post of posts) {
    post.image = project(post.image);
    post.sections = project(post.sections);
    await prepare(post.image, post.locale + '.image');
    await prepare(post.sections, post.locale + '.sections');
  }
  if (Date.parse(draft.publishedAt) > Date.now())
    throw new ContentError('Beitragsdatum liegt in der Zukunft.');
  const previous = (
    await client.query('SELECT post FROM published_documents WHERE document_id=$1', [draft.id])
  ).rows.map((row) => row.post);
  const changed = posts.some((post) => {
    const old = previous.find((p) => p.locale === post.locale);
    if (!old) return false;
    const { updatedAt: _, ...fields } = old;
    return !isDeepStrictEqual(fields, JSON.parse(JSON.stringify(post)));
  });
  const updatedAt = changed
    ? new Date().toISOString()
    : previous.length
      ? previous[0].updatedAt
      : draft.updatedAt;
  const revision = (
    await client.query(
      'INSERT INTO document_revisions (document_id,version,snapshot) VALUES ($1,$2,$3) RETURNING id',
      [draft.id, version, draft]
    )
  ).rows[0];
  for (const post of posts) {
    try {
      await client.query(
        `INSERT INTO published_documents (document_id,locale,slug,article_date,revision_id,post,search_body)
        VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (document_id,locale) DO UPDATE SET slug=excluded.slug,article_date=excluded.article_date,
          revision_id=excluded.revision_id,post=excluded.post,search_body=excluded.search_body`,
        [
          post.id,
          post.locale,
          post.slug,
          post.publishedAt,
          revision.id,
          { ...post, updatedAt },
          searchBody(post.sections)
        ]
      );
    } catch (error) {
      if ((error as { code: string }).code === '23505')
        throw new ContentError(post.locale.toUpperCase() + ' · Slug bereits vergeben.');
      throw error;
    }
  }
  await client.query(
    'UPDATE assets SET released_at=now() WHERE id=ANY($1::uuid[]) AND released_at IS NULL',
    [[...checked.keys()]]
  );
  await client.query('UPDATE documents SET released_version=$2 WHERE id=$1', [draft.id, version]);
}
