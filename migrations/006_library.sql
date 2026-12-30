-- Assets retain their exact historical rows. Optional technical metadata is write-once.
CREATE TABLE file_facts (
 file_id uuid PRIMARY KEY REFERENCES assets,
 source_file uuid REFERENCES assets,
 spec jsonb NOT NULL DEFAULT '{}',
 recipe jsonb,
 CHECK ((source_file IS NULL)=(recipe IS NULL) AND file_id<>source_file)
);
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON file_facts FOR EACH ROW EXECUTE FUNCTION protect_revision();
CREATE INDEX derived_files ON file_facts(source_file);
CREATE INDEX medium_files ON assets(media_id,created_at,id);
CREATE INDEX draft_usage ON content_refs(media_id) WHERE revision_id IS NULL;
CREATE INDEX published_usage ON release_files(media_id,release_id);
CREATE INDEX collections ON content_items USING gin ((draft#>'{meta,collections}')) WHERE kind='media';

-- Derivations are always made from a primary file. No derivative chains.
CREATE VIEW file_access AS
SELECT a.*, f.source_file, f.spec, f.recipe,
       (d.archived_at IS NOT NULL OR owner.archived_at IS NOT NULL) archived,
       (a.blocked_at IS NULL AND src.blocked_at IS NULL AND
        coalesce((d.draft#>>'{meta,expiry}')::date >= (clock_timestamp() AT TIME ZONE 'UTC')::date,true) AND
        coalesce((owner.draft#>>'{meta,expiry}')::date >= (clock_timestamp() AT TIME ZONE 'UTC')::date,true)) allowed
FROM assets a JOIN content_items d ON a.media_id=d.id
LEFT JOIN file_facts f ON f.file_id=a.id
LEFT JOIN assets src ON src.id=f.source_file
LEFT JOIN content_items owner ON owner.id=src.media_id;
CREATE OR REPLACE VIEW delivery_images AS
SELECT id,storage_key,mime,digest FROM file_access WHERE released_at IS NOT NULL AND allowed;
