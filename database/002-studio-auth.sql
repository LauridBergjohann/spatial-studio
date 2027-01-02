-- Studio only. Better Auth 1.7 email/password schema with app-specific table names.
BEGIN;
CREATE TABLE studio_users (
  id text PRIMARY KEY, name text NOT NULL, email text UNIQUE NOT NULL,
  "emailVerified" boolean NOT NULL, image text, active boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE studio_accounts (
  id text PRIMARY KEY, "accountId" text NOT NULL, "providerId" text NOT NULL,
  "userId" text NOT NULL REFERENCES studio_users(id) ON DELETE CASCADE,
  "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz, scope text, password text,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL,
  UNIQUE ("providerId", "accountId")
);
CREATE INDEX "studio_accounts_userId_idx" ON studio_accounts ("userId");

CREATE TABLE studio_sessions (
  id text PRIMARY KEY, "expiresAt" timestamptz NOT NULL, token text UNIQUE NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL,
  "ipAddress" text, "userAgent" text,
  "userId" text NOT NULL REFERENCES studio_users(id) ON DELETE CASCADE
);
CREATE INDEX "studio_sessions_userId_idx" ON studio_sessions ("userId");

CREATE TABLE studio_verifications (
  id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL, "expiresAt" timestamptz NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX studio_verifications_identifier_idx ON studio_verifications (identifier);

CREATE TABLE studio_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL,
  digest text UNIQUE NOT NULL, invited_by text NOT NULL REFERENCES studio_users(id),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '48 hours'
);
CREATE TABLE studio_attempts (
  key text PRIMARY KEY, attempts integer NOT NULL, expires_at timestamptz NOT NULL
);
CREATE INDEX ON studio_attempts (expires_at);

-- Serialize session issuance with deactivation. An in-flight login must not leave
-- a reusable session behind when another user disables this account.
CREATE FUNCTION studio_check_session() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM studio_users WHERE id = NEW."userId" AND active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account unavailable'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER check_active BEFORE INSERT ON studio_sessions
  FOR EACH ROW EXECUTE FUNCTION studio_check_session();

CREATE TABLE studio_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id text NOT NULL REFERENCES studio_projects(id),
  revision integer NOT NULL, actor text NOT NULL REFERENCES studio_users(id),
  kind text NOT NULL CHECK (kind IN ('created', 'saved', 'published')),
  release_id uuid, changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON studio_changes (project_id, changed_at DESC);

GRANT SELECT, INSERT, UPDATE ON studio_users, studio_accounts TO spatial_editor;
GRANT SELECT, INSERT, UPDATE, DELETE ON studio_sessions, studio_verifications,
  studio_invitations, studio_attempts TO spatial_editor;
GRANT SELECT, INSERT ON studio_changes TO spatial_editor;
COMMIT;
