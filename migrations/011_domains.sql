-- A typed relational extension. No old kind, catalogue entry or sealed row changes.
CREATE TABLE domain_entries (
 id uuid PRIMARY KEY,
 kind text NOT NULL,
 family text NOT NULL CHECK (family IN ('model','designer','series','reference','collection','kit','credits')),
 code text NOT NULL CHECK (length(code) BETWEEN 1 AND 180),
 UNIQUE(family,code),
 FOREIGN KEY (id,kind) REFERENCES content_items(id,kind),
 CHECK (CASE WHEN family='model' THEN kind IN ('catalog','page') ELSE kind='object' END)
);
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON domain_entries FOR EACH ROW EXECUTE FUNCTION protect_revision();
CREATE FUNCTION subtype_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.draft ? 'domain' OR (TG_OP='UPDATE' AND OLD.draft ? 'domain') THEN
  IF NOT EXISTS (SELECT FROM domain_entries WHERE id=NEW.id AND family=NEW.draft->>'domain')
    OR NEW.draft->'domainSpec' IS DISTINCT FROM '1'::jsonb THEN
   RAISE EXCEPTION 'Invalid domain registration';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER domain_guard AFTER INSERT OR UPDATE ON content_items
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION subtype_guard();
CREATE INDEX domain_by_rank ON content_items ((draft->>'domain'),(draft->>'rank'),id) WHERE draft ? 'domain' AND archived_at IS NULL;
CREATE INDEX domain_by_series ON content_items ((draft->>'seriesId'),id) WHERE draft->>'domain'='model';
CREATE INDEX domain_title ON content_items USING gin(to_tsvector('simple',coalesce(draft->>'title',''))) WHERE draft ? 'domain';
CREATE INDEX domain_consumers ON content_refs(target_id,role,source_id) WHERE target_id IS NOT NULL;
CREATE TABLE domain_imports (
 scope text PRIMARY KEY, source_hash text NOT NULL CHECK(source_hash ~ '^[0-9a-f]{64}$'),
 release_id uuid NOT NULL REFERENCES releases, witness jsonb NOT NULL
);
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON domain_imports FOR EACH ROW EXECUTE FUNCTION protect_revision();
CREATE TABLE domain_files (
 sha text NOT NULL CHECK(sha ~ '^[0-9a-f]{64}$'), role text NOT NULL, file_id uuid NOT NULL UNIQUE REFERENCES assets,
 PRIMARY KEY (sha,role)
);
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON domain_files FOR EACH ROW EXECUTE FUNCTION protect_revision();
