CREATE TABLE source_assets(
 path text NOT NULL, digest text NOT NULL, file_id uuid NOT NULL REFERENCES assets, PRIMARY KEY(path,digest)
);
CREATE TABLE section_imports(
 document_id uuid NOT NULL REFERENCES content_items, signature text NOT NULL, version int NOT NULL,
 release_id uuid NOT NULL REFERENCES releases, PRIMARY KEY(document_id,signature)
);
CREATE TRIGGER permanent BEFORE UPDATE OR DELETE ON source_assets FOR EACH ROW EXECUTE FUNCTION protect_revision();
CREATE TRIGGER permanent BEFORE UPDATE OR DELETE ON section_imports FOR EACH ROW EXECUTE FUNCTION protect_revision();
