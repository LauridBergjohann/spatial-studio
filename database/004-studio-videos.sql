BEGIN;
CREATE TABLE studio_videos (
  project_id text NOT NULL REFERENCES studio_projects(id),
  id uuid NOT NULL,
  video jsonb NOT NULL CHECK (video->>'id' = id::text AND video->>'type' = 'video'),
  PRIMARY KEY (project_id, id)
);
GRANT SELECT, INSERT, UPDATE(video), DELETE ON studio_videos TO spatial_editor;
COMMIT;
