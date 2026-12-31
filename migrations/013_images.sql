-- One owner per group. The chosen revision carries the precise mapping.
CREATE VIEW image_links AS
SELECT m.id owner,(r->>'source')::uuid source_id,(r->>'file')::uuid file_id,
 r->>'role' role,r->>'proof' proof
FROM content_items m CROSS JOIN LATERAL jsonb_array_elements(m.draft->'variants') r
WHERE m.kind='media';
