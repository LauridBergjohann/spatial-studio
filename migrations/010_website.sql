CREATE OR REPLACE VIEW delivery_pages AS
 SELECT a.generation,o.locale,m.kind,r.path,o.payload,o.search_body,o.article_date,o.image_mime
 FROM active_release p JOIN activations a USING(generation) JOIN releases s ON s.id=a.release_id
 JOIN release_outputs o USING(release_id) JOIN release_members m USING(release_id,document_id)
 LEFT JOIN release_routes r USING(release_id,document_id,locale)
 WHERE s.resolver='studio-pages/1' AND (m.kind='post' OR (m.kind IN ('page','catalog') AND o.payload ? 'template')
 OR (m.kind='menu' AND (o.payload->>'area' IN ('main','footer') OR o.payload ? 'global')));

CREATE UNIQUE INDEX one_website_group ON content_items((draft->>'global')) WHERE kind='menu' AND draft ? 'global';
