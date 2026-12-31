CREATE TABLE video_sources(
 id uuid NOT NULL DEFAULT uuidv7(),version integer NOT NULL DEFAULT 1 CHECK(version>0),
 provider text NOT NULL CHECK(provider IN('html5','youtube')),src text NOT NULL,
 PRIMARY KEY(id,version),UNIQUE(provider,src)
);
CREATE FUNCTION lock_video_source() RETURNS trigger LANGUAGE plpgsql AS $body$ BEGIN RAISE EXCEPTION 'Immutable source'; END $body$;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON video_sources
 FOR EACH ROW EXECUTE FUNCTION lock_video_source();
