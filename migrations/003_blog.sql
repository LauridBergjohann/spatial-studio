-- Only the public projection is indexed. Revisions and editorial dates are immutable.
ALTER TABLE published_documents ADD COLUMN search_body text;
CREATE OR REPLACE VIEW delivery_posts AS
  SELECT p.locale,p.slug,p.article_date,p.post,p.search_body,a.mime AS image_mime
  FROM published_documents p LEFT JOIN assets a
    ON a.id = split_part(p.post#>>'{image,src}', '/media/', 2)::uuid AND a.released_at IS NOT NULL;

-- Only an untouched first version created by the batch can later become due.
CREATE TABLE blog_imports (
  document_id text PRIMARY KEY REFERENCES documents,
  source_digest text NOT NULL
);
