-- Only localized, explicitly projected values of the active release.
CREATE VIEW delivery_collections AS
 SELECT a.generation,o.locale,o.document_id AS id,(o.payload->>'typeId')::uuid AS type_id,o.payload
 FROM active_release p JOIN activations a USING(generation)
 JOIN release_outputs o USING(release_id)
 JOIN content_items i ON i.id=o.document_id
 WHERE i.origin='collection-entry';
