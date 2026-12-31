-- Only the technical ledger of a wholly unused upload can be retired.
-- Asset ids and storage keys remain reserved, even after an interrupted unlink.
CREATE TABLE retired_files (
 file_id uuid PRIMARY KEY, medium uuid NOT NULL, storage_key uuid NOT NULL UNIQUE,
 digest text, requested_at timestamptz NOT NULL DEFAULT clock_timestamp(), cleaned_at timestamptz
);
CREATE FUNCTION guard_unused_media() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  IF TG_TABLE_NAME='file_facts' THEN
   IF EXISTS(SELECT FROM retired_files WHERE file_id=OLD.file_id AND cleaned_at IS NULL) THEN RETURN OLD; END IF;
  ELSIF OLD.kind='media' THEN
   IF EXISTS(SELECT FROM retired_files WHERE medium=OLD.document_id AND cleaned_at IS NULL)
    AND NOT EXISTS(SELECT FROM assets WHERE media_id=OLD.document_id)
    AND NOT EXISTS(SELECT FROM release_members WHERE document_id=OLD.document_id)
   THEN RETURN OLD; END IF;
  END IF;
 END IF;
 RAISE EXCEPTION 'Immutable revision';
END $$;
CREATE OR REPLACE TRIGGER immutable BEFORE UPDATE OR DELETE ON core_revisions
 FOR EACH ROW EXECUTE FUNCTION guard_unused_media();
CREATE OR REPLACE TRIGGER immutable BEFORE UPDATE OR DELETE ON file_facts
 FOR EACH ROW EXECUTE FUNCTION guard_unused_media();

CREATE FUNCTION prevent_retired() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='assets' THEN
  IF EXISTS(SELECT FROM retired_files WHERE storage_key::text=NEW.storage_key OR file_id=NEW.id) THEN RAISE EXCEPTION 'Upload retired'; END IF;
 ELSIF EXISTS(SELECT FROM retired_files WHERE strpos(to_jsonb(NEW)::text,file_id::text)>0 OR strpos(to_jsonb(NEW)::text,medium::text)>0)
 THEN RAISE EXCEPTION 'Retired file in draft';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER retired BEFORE INSERT ON assets FOR EACH ROW EXECUTE FUNCTION prevent_retired();
CREATE TRIGGER retired BEFORE INSERT OR UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION prevent_retired();
CREATE TRIGGER retired BEFORE INSERT OR UPDATE ON content_items FOR EACH ROW EXECUTE FUNCTION prevent_retired();
CREATE TRIGGER retired BEFORE INSERT ON core_revisions FOR EACH ROW EXECUTE FUNCTION prevent_retired();
CREATE TRIGGER retired BEFORE INSERT ON document_revisions FOR EACH ROW EXECUTE FUNCTION prevent_retired();
