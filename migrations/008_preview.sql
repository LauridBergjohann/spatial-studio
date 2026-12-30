-- Expiring private grants have no public read permission. Logout cascades to tickets.
CREATE TABLE studio_preview(
 release_id uuid PRIMARY KEY REFERENCES releases,
 owner_session text NOT NULL REFERENCES session ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE TABLE preview_tickets(
 ticket_hash text PRIMARY KEY,release_id uuid NOT NULL REFERENCES studio_preview ON DELETE CASCADE,
 locale text NOT NULL CHECK(locale IN ('de','en')), path text NOT NULL, expires_at timestamptz NOT NULL
);
CREATE INDEX preview_expiry ON studio_preview(expires_at);
