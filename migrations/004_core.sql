-- Additive expansion. The v1 blog tables and immutable snapshots stay intact.
CREATE TABLE content_items (
 id uuid PRIMARY KEY DEFAULT uuidv7() CHECK(uuid_extract_version(id) IS NOT DISTINCT FROM 7),
 kind text NOT NULL CHECK(kind IN ('post','page','menu','media','scene','object','resource','catalog')),
 origin text NOT NULL, source_key text NOT NULL, source_hash text,
 version int NOT NULL CHECK(version>0), format int NOT NULL CHECK(format>0),
 draft jsonb NOT NULL, archived_at timestamptz,
 UNIQUE(origin,source_key), UNIQUE(id,kind)
);
CREATE FUNCTION protect_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (OLD.id,OLD.kind,OLD.origin,OLD.source_key) IS DISTINCT FROM (NEW.id,NEW.kind,NEW.origin,NEW.source_key)
 OR NEW.version<OLD.version OR (NEW.version=OLD.version AND (OLD.draft,OLD.format) IS DISTINCT FROM (NEW.draft,NEW.format))
 THEN RAISE EXCEPTION 'Immutable identity or stale version'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER identity_guard BEFORE UPDATE ON content_items FOR EACH ROW EXECUTE FUNCTION protect_identity();

CREATE TABLE core_revisions (
 id bigint PRIMARY KEY DEFAULT nextval('document_revisions_id_seq'),
 document_id uuid NOT NULL, kind text NOT NULL, version int NOT NULL CHECK(version>0),
 format int NOT NULL CHECK(format>0), snapshot jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(document_id,kind) REFERENCES content_items(id,kind),
 UNIQUE(document_id,version), UNIQUE(document_id,id,version), UNIQUE(document_id,id,kind)
);
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON core_revisions FOR EACH ROW EXECUTE FUNCTION protect_revision();
ALTER TABLE assets ADD COLUMN media_id uuid,
 ADD COLUMN media_kind text GENERATED ALWAYS AS ('media') STORED,
 ADD COLUMN blocked_at timestamptz,
 ADD CONSTRAINT asset_medium FOREIGN KEY(media_id,media_kind) REFERENCES content_items(id,kind),
 ADD UNIQUE(media_id,id);
CREATE FUNCTION protect_file() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (OLD.media_id IS NOT NULL AND NEW.media_id IS DISTINCT FROM OLD.media_id)
 OR (to_jsonb(OLD)-ARRAY['media_id','media_kind','released_at','blocked_at']) IS DISTINCT FROM
 (to_jsonb(NEW)-ARRAY['media_id','media_kind','released_at','blocked_at'])
 OR (OLD.released_at IS NOT NULL AND NEW.released_at IS DISTINCT FROM OLD.released_at)
 THEN RAISE EXCEPTION 'Immutable file'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER asset_guard BEFORE UPDATE ON assets FOR EACH ROW EXECUTE FUNCTION protect_file();

CREATE TABLE content_refs (
 source_id uuid NOT NULL REFERENCES content_items, source_version int NOT NULL, revision_id bigint,
 locale text NOT NULL CHECK(locale IN ('de','en')), pointer text NOT NULL, role text NOT NULL,
 target_id uuid REFERENCES content_items, anchor text, media_id uuid, file_id uuid, issue text,
 FOREIGN KEY(source_id,revision_id,source_version) REFERENCES core_revisions(document_id,id,version),
 FOREIGN KEY(media_id,file_id) REFERENCES assets(media_id,id) MATCH FULL,
 CHECK(num_nonnulls(target_id,file_id,issue)=1),
 UNIQUE NULLS NOT DISTINCT(source_id,revision_id,locale,pointer,role)
);
CREATE INDEX refs_target ON content_refs(target_id,anchor,source_id);
CREATE INDEX refs_files ON content_refs(file_id,source_id);
CREATE FUNCTION check_ref() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.revision_id IS NULL AND NOT EXISTS(SELECT FROM content_items WHERE id=NEW.source_id AND version=NEW.source_version)
 THEN RAISE EXCEPTION 'Stale draft reference'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER ref_guard BEFORE INSERT OR UPDATE ON content_refs FOR EACH ROW EXECUTE FUNCTION check_ref();

CREATE TABLE releases (
 id uuid PRIMARY KEY DEFAULT uuidv7(), base_generation bigint NOT NULL, selection jsonb NOT NULL,
 catalog_hash text NOT NULL, resolver text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 digest text, sealed_at timestamptz, CHECK((sealed_at IS NULL)=(digest IS NULL))
);
CREATE TABLE release_members (
 release_id uuid NOT NULL REFERENCES releases, document_id uuid NOT NULL, kind text NOT NULL,revision_id bigint NOT NULL,
 PRIMARY KEY(release_id,document_id),
 FOREIGN KEY(document_id,revision_id,kind) REFERENCES core_revisions(document_id,id,kind)
);
CREATE INDEX members_history ON release_members(revision_id,release_id);
CREATE TABLE release_outputs (
 release_id uuid NOT NULL,document_id uuid NOT NULL,locale text NOT NULL CHECK(locale IN ('de','en')),
 payload jsonb NOT NULL, search_body text, article_date timestamptz, image_mime text,
 PRIMARY KEY(release_id,document_id,locale),
 FOREIGN KEY(release_id,document_id) REFERENCES release_members
);
CREATE INDEX post_order ON release_outputs(release_id,locale,article_date DESC,document_id) WHERE article_date IS NOT NULL;
CREATE TABLE release_routes (
 release_id uuid NOT NULL,document_id uuid NOT NULL,locale text NOT NULL,path text NOT NULL,
 PRIMARY KEY(release_id,locale,path),UNIQUE(release_id,document_id,locale),
 FOREIGN KEY(release_id,document_id,locale) REFERENCES release_outputs
);
CREATE TABLE release_files (
 release_id uuid NOT NULL,document_id uuid NOT NULL,locale text NOT NULL,pointer text NOT NULL,role text NOT NULL,
 media_id uuid NOT NULL,file_id uuid NOT NULL,
 PRIMARY KEY(release_id,document_id,locale,pointer,role),
 FOREIGN KEY(release_id,document_id,locale) REFERENCES release_outputs,
 FOREIGN KEY(media_id,file_id) REFERENCES assets(media_id,id),
 FOREIGN KEY(release_id,media_id) REFERENCES release_members
);
CREATE INDEX file_use ON release_files(file_id,release_id);
CREATE TABLE route_claims (
 namespace text NOT NULL CHECK(namespace IN ('de','en','neutral','go')),
 path text NOT NULL, document_id uuid NOT NULL REFERENCES content_items,
 PRIMARY KEY(namespace,path),
 CHECK(CASE WHEN namespace='go' THEN path ~ '^[A-Za-z0-9_-]{10}$'
 ELSE path='' OR path ~ '^[a-z0-9]+([/-][a-z0-9]+)*$' END)
);
CREATE UNIQUE INDEX one_share_key ON route_claims(document_id) WHERE namespace='go';
CREATE INDEX address_history ON route_claims(document_id,namespace);
CREATE TRIGGER permanent BEFORE UPDATE OR DELETE ON route_claims FOR EACH ROW EXECUTE FUNCTION protect_revision();
-- Private claims are proposals, never a public reservation.
CREATE TABLE release_claims (
 LIKE route_claims INCLUDING CONSTRAINTS,
 release_id uuid NOT NULL REFERENCES releases,source text NOT NULL,
 PRIMARY KEY(release_id,namespace,path),
 FOREIGN KEY(document_id) REFERENCES content_items
);
CREATE UNIQUE INDEX one_proposed_key ON release_claims(release_id,document_id) WHERE namespace='go';
CREATE TABLE activations (
 generation bigint PRIMARY KEY,release_id uuid NOT NULL REFERENCES releases,reason text NOT NULL,
 activated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX activation_history ON activations(release_id,generation DESC);
CREATE TRIGGER permanent BEFORE UPDATE OR DELETE ON activations FOR EACH ROW EXECUTE FUNCTION protect_revision();
CREATE TABLE active_release (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),generation bigint NOT NULL REFERENCES activations
);
CREATE TABLE takeovers (
 name text PRIMARY KEY,source_hash text NOT NULL,release_id uuid REFERENCES releases,validated boolean NOT NULL DEFAULT false,
 switched boolean NOT NULL DEFAULT false
);

CREATE FUNCTION release_manifest(r uuid) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT encode(sha256(convert_to(jsonb_build_array(
  (SELECT to_jsonb(x)-'sealed_at'-'digest' FROM releases x WHERE id=r),
  (SELECT jsonb_agg(to_jsonb(x) ORDER BY document_id) FROM release_members x WHERE release_id=r),
  (SELECT jsonb_agg(to_jsonb(x) ORDER BY document_id,locale) FROM release_outputs x WHERE release_id=r),
  (SELECT jsonb_agg(to_jsonb(x) ORDER BY document_id,locale) FROM release_routes x WHERE release_id=r),
  (SELECT jsonb_agg(to_jsonb(x) ORDER BY document_id,locale,pointer,role) FROM release_files x WHERE release_id=r),
  (SELECT jsonb_agg(to_jsonb(x) ORDER BY namespace,path) FROM release_claims x WHERE release_id=r)
 )::text,'UTF8')),'hex')
$$;
CREATE FUNCTION seal_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND OLD.sealed_at IS NOT NULL) THEN RAISE EXCEPTION 'Sealed release'; END IF;
 IF NEW.sealed_at IS NOT NULL THEN
 IF TG_OP='INSERT' OR (to_jsonb(OLD)-'sealed_at'-'digest') IS DISTINCT FROM (to_jsonb(NEW)-'sealed_at'-'digest')
 OR NEW.digest IS DISTINCT FROM release_manifest(NEW.id)
 OR (NOT EXISTS(SELECT FROM release_members WHERE release_id=NEW.id) AND NEW.selection='{}')
 OR EXISTS(SELECT FROM release_members m CROSS JOIN (VALUES('de'),('en')) AS l(lang)
 LEFT JOIN release_outputs o ON (o.release_id,o.document_id,o.locale)=(m.release_id,m.document_id,l.lang)
 LEFT JOIN release_routes r ON (r.release_id,r.document_id,r.locale)=(m.release_id,m.document_id,l.lang)
 WHERE m.release_id=NEW.id AND (o.payload IS NULL OR (m.kind IN ('page','post','catalog') AND
 (r.path IS NULL OR NOT EXISTS(SELECT FROM release_claims c WHERE c.release_id=m.release_id AND c.document_id=m.document_id AND c.namespace='go')))))
 THEN RAISE EXCEPTION 'Incomplete release'; END IF;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER seal BEFORE INSERT OR UPDATE OR DELETE ON releases FOR EACH ROW EXECUTE FUNCTION seal_guard();
CREATE FUNCTION member_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE stamp timestamptz;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Immutable release child'; END IF;
 SELECT sealed_at INTO stamp FROM releases WHERE id=NEW.release_id FOR UPDATE;
 IF stamp IS NOT NULL THEN RAISE EXCEPTION 'Sealed release'; END IF;
 RETURN NEW;
END $$;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['members','outputs','routes','files','claims'] LOOP
 EXECUTE format('CREATE TRIGGER frozen BEFORE INSERT OR UPDATE OR DELETE ON release_%I FOR EACH ROW EXECUTE FUNCTION member_guard()',t);
 END LOOP;
END $$;
CREATE FUNCTION activation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM releases WHERE id=NEW.release_id AND sealed_at IS NOT NULL)
 THEN RAISE EXCEPTION 'Not sealed'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER activate BEFORE INSERT ON activations FOR EACH ROW EXECUTE FUNCTION activation_guard();
