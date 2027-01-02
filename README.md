# Spatial Studio

A headless CMS for websites and spatial content. This development branch supports multiple
projects, names, content languages, draft editing and reviewable releases. Other content types,
authentication and analytics are pending. The media storage client is available for integration
tests. There is no upload UI or public media route yet.

## Cloud development

Use Node.js 24 and npm 11. Run commands from the repository root. Both SvelteKit apps run
locally against **two separate Neon Postgres projects**. No local database, object server
or Docker daemon is required.

**Keep Studio on loopback.** Until accounts are implemented, anyone who can reach the editor
can manage all projects. Do not proxy or tunnel the dev servers. Studio denies remote access
and stays disabled on Vercel. Delivery runs independently.

### First installation

1. Run `npm ci`.
2. Create two fresh, dedicated Neon projects. Use the same region for Studio and Delivery.
   Each Neon project can hold multiple CMS sites.
3. In a private shell, supply the direct owner URLs as `STUDIO_ADMIN_URL` and
   `DELIVERY_ADMIN_URL`. Keep them out of source control and application environments.
4. Run `npm run setup` **once**. It provisions the schemas and restricted login roles,
   then writes per-app pooled connections with `sslmode=verify-full` and channel binding.
   Remove both admin variables from the shell before starting the apps.

Setup is a bootstrap for empty databases. It refuses to overwrite existing app files or roles.
These are independent databases. If provisioning fails partway through, inspect the created
objects before retrying. For an existing installation supply the app variables below directly.
No local development data or old S3 releases are imported.

### Everyday development

Run `npm run dev` and open [Studio](http://127.0.0.1:5173) and
[Delivery](http://127.0.0.1:5174). Use `npm run dev:studio` or `npm run dev:delivery`
for one app. The optional `docker compose up --build --wait` runs only the two applications
at [Studio](http://127.0.0.1:3000) and [Delivery](http://127.0.0.1:3001) against the same cloud
databases. Use the exact Studio origin for form submissions.

| Server-side configuration                         | Purpose                                              |
| ------------------------------------------------- | ---------------------------------------------------- |
| `apps/studio/.env.local` → `DATABASE_URL`         | Studio project, role `spatial_editor`                |
| `apps/studio/.env.local` → `PUBLISH_DATABASE_URL` | Delivery project, role `spatial_publisher`           |
| `apps/delivery/.env.local` → `DATABASE_URL`       | Delivery project, role `spatial_reader`              |
| `apps/delivery/.env.local` → `SPATIAL_PROJECT_ID` | Site ID assigned to this reader, initially `default` |

Both files are private and ignored by Git and Docker builds. Store runtime credentials in the
hosting provider's server secrets for deployed apps. Never give Delivery the Studio or publisher
connection. For Vercel, use the app workspace as the root directory and include the shared files
outside it. The build selects the Vercel adapter when `VERCEL=1` and the Node adapter otherwise.

### Private media storage

The database setup is independent of object storage. Keep originals in a private
`spatial-originals` bucket on the Studio branch. Use the [Neon S3 connection settings](https://neon.com/docs/storage/get-started)
and a [Neon credential](https://neon.com/docs/storage/authentication) with `storage:read` and
`storage:write`. Delivery never receives this credential. Use a separate bucket for releases.

| App environment file       | Variable prefix | Target            | Access                 |
| -------------------------- | --------------- | ----------------- | ---------------------- |
| `apps/studio/.env.local`   | `MEDIA_S3_`     | Studio originals  | Neon read and write    |
| `apps/studio/.env.local`   | `PUBLISH_S3_`   | Delivery releases | R2 Object Read & Write |
| `apps/delivery/.env.local` | `MEDIA_S3_`     | Delivery releases | R2 Object Read only    |

For each connection, append `ENDPOINT`, `REGION`, `BUCKET`, `ACCESS_KEY_ID` and
`SECRET_ACCESS_KEY` to the prefix. For example, `MEDIA_S3_ENDPOINT` is the HTTPS origin
of the branch, without a bucket path. The client uses path-style requests.
Neon credentials are branch-scoped. Write access includes deletion. Object keys such as
`projects/<project-id>/media/<asset-uuid>` organize files, but do not enforce permissions
between sites on a shared branch. Check project access before serving objects or signing URLs.

#### Configure Cloudflare R2 for releases

1. [Activate R2](https://developers.cloudflare.com/r2/get-started/) and create a private
   Standard bucket such as `spatial-published-dev`. Choose [EU jurisdiction](https://developers.cloudflare.com/r2/reference/data-location/)
   for EU storage. Keep the public development URL and custom domains disabled for development.
2. Create [two R2 tokens](https://developers.cloudflare.com/r2/api/tokens/) with the permissions
   in the table. Limit each to the release bucket. Use the S3 Access Key ID and Secret Access Key
   shown once for each token. Neither app needs admin permissions.
3. Stop both apps. After configuring Neon originals, supply the following setup variables
   in a private shell or secret manager. Keep them out of source control and shell history.

   | Setup variable                                             | Value                                                            |
   | ---------------------------------------------------------- | ---------------------------------------------------------------- |
   | `R2_ACCOUNT_ID`                                            | Cloudflare account ID                                            |
   | `R2_BUCKET`                                                | Release bucket name                                              |
   | `R2_JURISDICTION`                                          | `eu` for EU jurisdiction or `default` for an unrestricted bucket |
   | `R2_PUBLISH_ACCESS_KEY_ID`, `R2_PUBLISH_SECRET_ACCESS_KEY` | Publisher's S3 keys                                              |
   | `R2_READ_ACCESS_KEY_ID`, `R2_READ_SECRET_ACCESS_KEY`       | Reader's S3 keys                                                 |

4. Run `npm run setup:r2`. It tests both stores before replacing the two release connections
   in the existing app files. It uses S3 region `auto` and selects the endpoint for the bucket
   jurisdiction. It does not copy files, remove existing buckets, revoke old tokens or configure
   a CDN. Migrate existing media separately before switching. Clear the setup variables and restart.

For an all-Neon setup, skip the R2 step. Configure the two release connections manually
with a private bucket on the Delivery branch, a write-only publisher (`storage:write`) and a
reader (`storage:read`).

Run `npm run test:storage` from the repository root to verify both private buckets.
This live test writes a small random test object to each bucket, checks partial downloads
and denied access, then removes the objects and checks that they are gone.

## Try a publication

1. Under **General**, edit the default project and save a draft. Open **Developer** to inspect
   Studio's `GET /api/v1/content/general?project=default`.
2. On Delivery, `GET /api/v1/content/general` returns 404 before the first publication.
3. Review the saved draft and publish. Verify the Delivery response. Save another draft and
   check that Delivery continues to serve the last published version.
4. Use **+** in the project selector to create another site. It receives a permanent UUID.
   Delivery ignores project query parameters and its database view also checks the login's assigned site.

Both apps expose `GET /health` for process health. The Studio database owns
[project metadata and draft revisions](database/001-projects.sql).
The [Delivery schema](database/001-delivery.sql) stores immutable snapshots and one active
release pointer per site. The publisher inserts the approved snapshot and conditionally switches
the pointer in one transaction on Delivery. An outdated pointer causes a rollback.
Only public fields enter a release. The reader can query only the current view.

For each additional Delivery deployment, provision a separate restricted SQL login on the Delivery
project. Grant it USAGE on the delivery schema and SELECT on delivery.current_general.
As the owner, insert the login name and site ID into delivery.readers. Configure the new deployment
with that login's pooled URL and matching `SPATIAL_PROJECT_ID`. Renaming a site does not affect the ID.

## Verify

```sh
npm run format:check
npm run check
npm test
npm run build
```

For `npm run test:integration`, create disposable Neon child branches of both freshly
provisioned projects before publishing anything. Supply their scoped app URLs through
`TEST_STUDIO_URL`, `TEST_PUBLISH_URL` and `TEST_DELIVERY_URL` respectively.
The test writes synthetic records and requires an unpublished default site. Use only disposable
branches and discard them afterwards. The test never falls back to application credentials.
