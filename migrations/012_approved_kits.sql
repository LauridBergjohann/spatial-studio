-- Only the validated importer may create an approved technical binding.
CREATE TABLE approved_kits (
 document_id uuid NOT NULL REFERENCES domain_entries(id),
 version integer NOT NULL CHECK(version>0), witness jsonb NOT NULL CHECK(witness->>'domain'='kit'),
 PRIMARY KEY(document_id,version)
);
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON approved_kits FOR EACH ROW EXECUTE FUNCTION protect_revision();
