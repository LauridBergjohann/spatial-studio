CREATE TABLE studio_images (
  project_id text NOT NULL REFERENCES studio_projects(id),
  id uuid NOT NULL,
  image jsonb NOT NULL CHECK (image->>'id' = id::text AND image->>'type' = 'image'),
  PRIMARY KEY (project_id, id)
);
GRANT SELECT, INSERT, UPDATE(image), DELETE ON studio_images TO spatial_editor;
