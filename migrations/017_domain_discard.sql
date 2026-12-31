-- A registration may disappear only together with its unused, private parent.
-- No changes to the immutable revision, release, route or asset guards.
CREATE FUNCTION discardable_domain(d content_items) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT CASE WHEN d.origin = 'domain:' || (d.draft->>'domain')
   AND d.draft->>'domain' <> 'kit'
   AND EXISTS(SELECT FROM domain_entries WHERE id=d.id)
   AND NOT EXISTS(SELECT FROM core_revisions WHERE document_id=d.id)
   AND NOT EXISTS(SELECT FROM route_claims WHERE document_id=d.id)
   AND NOT EXISTS(SELECT FROM release_claims WHERE document_id=d.id)
   AND NOT EXISTS(SELECT FROM content_refs WHERE target_id=d.id)
 THEN NOT EXISTS(SELECT FROM content_items WHERE id<>d.id AND strpos(draft::text,d.id::text)>0)
  AND NOT EXISTS(SELECT FROM core_revisions WHERE strpos(snapshot::text,d.id::text)>0)
  AND NOT EXISTS(SELECT FROM domain_imports WHERE strpos(witness::text,d.id::text)>0)
  AND NOT EXISTS(SELECT FROM releases WHERE strpos(selection::text,d.id::text)>0)
 ELSE false END
$$;

CREATE FUNCTION guard_domain_removal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='domain_entries' THEN
  IF TG_OP='DELETE' AND NOT EXISTS(SELECT FROM content_items WHERE id=OLD.id)
  THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Immutable registration';
 END IF;
 IF OLD.draft ? 'domain' AND NOT discardable_domain(OLD) THEN
  RAISE EXCEPTION 'Protected collection entry';
 END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER domain_removal BEFORE DELETE ON content_items
 FOR EACH ROW EXECUTE FUNCTION guard_domain_removal();
CREATE OR REPLACE TRIGGER immutable BEFORE UPDATE OR DELETE ON domain_entries
 FOR EACH ROW EXECUTE FUNCTION guard_domain_removal();
ALTER TABLE domain_entries DROP CONSTRAINT domain_entries_id_kind_fkey,
 ADD FOREIGN KEY (id,kind) REFERENCES content_items(id,kind) ON DELETE CASCADE;
