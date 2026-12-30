-- The old catalogue remains the compatibility witness even when editorial fields change.
CREATE FUNCTION check_catalogue_source() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.kind='catalog' AND (OLD.source_hash IS DISTINCT FROM NEW.source_hash
 OR (CASE WHEN OLD.draft ? 'pageSpec' THEN OLD.draft->'basis' ELSE OLD.draft END)
 IS DISTINCT FROM (CASE WHEN NEW.draft ? 'pageSpec' THEN NEW.draft->'basis' ELSE NEW.draft END)) THEN
 RAISE EXCEPTION 'Immutable catalogue source';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER catalogue_source BEFORE UPDATE ON content_items FOR EACH ROW EXECUTE FUNCTION check_catalogue_source();
CREATE TABLE page_imports(
 name text PRIMARY KEY, source_hash text NOT NULL, release_id uuid NOT NULL REFERENCES releases
);
CREATE TRIGGER permanent BEFORE UPDATE OR DELETE ON page_imports FOR EACH ROW EXECUTE FUNCTION protect_revision();
CREATE INDEX page_children ON content_items((draft#>>'{position,parentId}')) WHERE kind IN ('catalog','page');
CREATE VIEW delivery_site AS SELECT a.generation,r.resolver FROM active_release p JOIN activations a USING(generation) JOIN releases r ON r.id=a.release_id;
CREATE VIEW delivery_pages AS
 SELECT a.generation,o.locale,m.kind,r.path,o.payload,o.search_body,o.article_date,o.image_mime
 FROM active_release p JOIN activations a USING(generation) JOIN releases s ON s.id=a.release_id
 JOIN release_outputs o USING(release_id) JOIN release_members m USING(release_id,document_id)
 LEFT JOIN release_routes r USING(release_id,document_id,locale)
 WHERE s.resolver='studio-pages/1' AND (m.kind='post' OR (m.kind IN ('page','catalog') AND o.payload ? 'template')
 OR (m.kind='menu' AND o.payload->>'area' IN ('main','footer')));
