-- Used only by the local PostgreSQL container on first boot.
\getenv app_password LOCAL_STUDIO_PASSWORD
CREATE ROLE studio LOGIN PASSWORD :'app_password';
GRANT SELECT, INSERT (name, languages), UPDATE (name, languages, revision)
  ON studio_projects TO studio;
