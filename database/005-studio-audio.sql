BEGIN;
CREATE TABLE studio_audio (
  project_id text NOT NULL REFERENCES studio_projects(id),
  id uuid NOT NULL,
  audio jsonb NOT NULL CHECK (audio->>'id' = id::text AND audio->>'type' = 'audio'),
  PRIMARY KEY (project_id, id)
);
GRANT SELECT, INSERT, UPDATE(audio), DELETE ON studio_audio TO spatial_editor;
COMMIT;
