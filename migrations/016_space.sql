CREATE TABLE spatial_import (
 source text PRIMARY KEY, working text NOT NULL, members jsonb NOT NULL,
 release_id uuid NOT NULL UNIQUE REFERENCES releases(id)
);
CREATE FUNCTION preserve_spatial_import() RETURNS trigger LANGUAGE plpgsql AS $body$ BEGIN RAISE EXCEPTION 'Immutable spatial import';END $body$;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON spatial_import
 FOR EACH ROW EXECUTE FUNCTION preserve_spatial_import();
