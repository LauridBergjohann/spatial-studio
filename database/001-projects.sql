BEGIN;

CREATE TABLE IF NOT EXISTS studio_projects (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  languages jsonb NOT NULL DEFAULT '["en"]'::jsonb
    CHECK (jsonb_typeof(languages) = 'array' AND jsonb_array_length(languages) > 0),
  revision integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO studio_projects (id, name) VALUES ('default', 'My website')
ON CONFLICT (id) DO NOTHING;

COMMIT;
