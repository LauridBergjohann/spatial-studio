BEGIN;
ALTER TABLE delivery.releases ADD COLUMN videos jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(videos) = 'array');

CREATE VIEW delivery.current_media WITH (security_barrier = true) AS
  SELECT r.project_id, r.id, r.general, r.images, r.videos
  FROM delivery.current_general AS g
  JOIN delivery.releases AS r ON (r.project_id, r.id) = (g.project_id, g.id);

GRANT SELECT ON delivery.current_media TO spatial_publisher, spatial_reader;
COMMIT;
