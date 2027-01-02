BEGIN;
ALTER TABLE delivery.releases ADD COLUMN images jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(images) = 'array');

CREATE VIEW delivery.current_images WITH (security_barrier = true) AS
  SELECT r.project_id, r.id, r.general, r.images
  FROM delivery.current_general AS g
  JOIN delivery.releases AS r ON (r.project_id, r.id) = (g.project_id, g.id);

GRANT SELECT ON delivery.current_images TO spatial_publisher, spatial_reader;
COMMIT;
