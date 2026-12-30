CREATE OR REPLACE VIEW delivery_posts AS
 SELECT o.locale,r.path AS slug,o.article_date,o.payload-'sharePath' AS post,o.search_body,o.image_mime
 FROM active_release p JOIN activations a USING(generation) JOIN release_outputs o USING(release_id)
 JOIN release_routes r USING(release_id,document_id,locale) WHERE o.article_date IS NOT NULL;
CREATE OR REPLACE VIEW delivery_images AS
 SELECT id,storage_key,mime,digest FROM assets WHERE released_at IS NOT NULL AND blocked_at IS NULL;
CREATE VIEW delivery_routes AS
 SELECT c.namespace,c.path,r.locale,r.path AS canonical,o.payload->>'sharePath' AS share_path,
 o.payload->>'id' AS public_id,a.release_id
 FROM route_claims c JOIN release_routes r USING(document_id)
 JOIN release_outputs o USING(release_id,document_id,locale)
 JOIN activations a USING(release_id) JOIN active_release p USING(generation);
CREATE VIEW delivery_articles AS
 SELECT o.locale,r.path AS slug,o.payload AS post,o.search_body,o.image_mime,o.article_date,a.release_id
 FROM active_release p JOIN activations a USING(generation) JOIN release_outputs o USING(release_id)
 JOIN release_routes r USING(release_id,document_id,locale) WHERE article_date IS NOT NULL;
