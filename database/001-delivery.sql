-- Apply only to the Delivery project. No drafts or user data belong here.
CREATE SCHEMA delivery;
CREATE TABLE delivery.releases (
  project_id text NOT NULL,
  id uuid NOT NULL,
  general jsonb NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, id)
);

CREATE TABLE delivery.live (
  project_id text PRIMARY KEY,
  release_id uuid NOT NULL,
  FOREIGN KEY (project_id, release_id) REFERENCES delivery.releases (project_id, id)
);

-- Scope each public service account to explicitly assigned projects.
CREATE TABLE delivery.readers (
  role_name name PRIMARY KEY,
  project_id text NOT NULL
);
INSERT INTO delivery.readers VALUES ('spatial_reader', 'default');

CREATE VIEW delivery.current_general WITH (security_barrier = true) AS
  SELECT r.project_id, r.id, r.general
  FROM delivery.live AS l
  JOIN delivery.releases AS r ON (r.project_id, r.id) = (l.project_id, l.release_id)
  WHERE current_user = 'spatial_publisher' OR r.project_id =
    (SELECT project_id FROM delivery.readers WHERE role_name = current_user);

GRANT USAGE ON SCHEMA delivery TO spatial_publisher, spatial_reader;
GRANT SELECT ON delivery.current_general TO spatial_publisher, spatial_reader;
GRANT INSERT ON delivery.releases TO spatial_publisher;
GRANT SELECT, INSERT, UPDATE (release_id) ON delivery.live TO spatial_publisher;
