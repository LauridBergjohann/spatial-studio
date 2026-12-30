CREATE TABLE documents (
  id text PRIMARY KEY, draft jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1, released_version integer,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (draft ->> 'id' = id)
);
CREATE TABLE document_revisions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  document_id text NOT NULL REFERENCES documents, version integer NOT NULL,
  snapshot jsonb NOT NULL, released_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, version)
);
CREATE FUNCTION protect_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Immutable revision'; END;
$$;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON document_revisions
FOR EACH ROW EXECUTE FUNCTION protect_revision();

CREATE TABLE published_documents (
  document_id text NOT NULL REFERENCES documents, locale text NOT NULL CHECK (locale IN ('de','en')),
  slug text NOT NULL, revision_id bigint NOT NULL REFERENCES document_revisions,
  article_date timestamptz NOT NULL, post jsonb NOT NULL,
  PRIMARY KEY (document_id, locale), UNIQUE (locale,slug)
);
CREATE TABLE assets (
  id uuid PRIMARY KEY, storage_key text UNIQUE NOT NULL, name text NOT NULL,
  mime text NOT NULL, width integer NOT NULL, height integer NOT NULL,
  digest text NOT NULL, released_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);

-- The delivery login only sees these two projections.
CREATE VIEW delivery_posts AS SELECT locale,slug,article_date,post FROM published_documents;
CREATE VIEW delivery_images AS SELECT id,storage_key,mime,digest FROM assets WHERE released_at IS NOT NULL;
