# Spatial Studio

A self-hosted headless CMS for websites and spatial content. This development branch supports
project creation, switching, editing the name and content languages, and publishing those
settings. Other content types, authentication, media uploads and analytics collection are pending.

**Keep Studio on loopback.** Until user accounts are available, anyone who can reach the local
editor can manage every project. Do not proxy or tunnel the development services. Studio denies
non-local requests and stays disabled on Vercel. Delivery runs independently.

## Local development

Use Node.js 24, npm 11 and Docker Compose v2 with Linux containers. From the repository root run

```sh
npm ci
npm run setup
npm run dev
```

Setup generates random local service credentials in the ignored root `.env` if it does not exist.
It starts PostgreSQL 18 and an S3-compatible SeaweedFS server on loopback ports 15432 and 18333.
The applications use PostgreSQL and S3 in every environment. The local services persist their own
data in Docker volumes. Keep the generated credentials with the volumes. Setup leaves an existing
`.env` untouched. If supplying your own, see `.env.example` and use independent random hex values.

Open [Studio](http://127.0.0.1:5173) and [Delivery](http://127.0.0.1:5174). Run
`npm run dev:studio` or `npm run dev:delivery` for one app.
For the full local stack, run `docker compose up --build --wait` after setup. Use
[Studio in Docker](http://127.0.0.1:3000) and [Delivery in Docker](http://127.0.0.1:3001).
Use the exact Studio origin for form submissions. Both modes use the same local services.
Stop the containers with `docker compose down` to keep data.

## Try two projects

1. Under **General**, save a draft in the default project. Preview the saved JSON in **Developer**.
2. Open `GET /api/v1/content/general` on Delivery. An empty store returns 404.
3. Review and publish the settings. Save another draft. Delivery still serves the released settings.
4. Use **+** in the project selector to create another project. It receives a permanent UUID.
   Its name and languages can change without moving any objects or requiring new credentials.
5. Under **Developer**, copy the project's `SPATIAL_PROJECT_ID`. To switch local Delivery,
   put that setting in the root `.env` and restart the development server or recreate the Delivery
   container. For multiple live sites, configure a separate Delivery deployment for each ID.

Studio accepts a `project` query parameter on the general endpoint. Delivery always uses its
server configuration. Both apps expose `GET /health` for process health.

## Storage and deployment

The central PostgreSQL database stores project IDs, names, ordered language tags (JSONB) and draft
revisions. Updates require the last observed revision. Each release writes only the public fields
to `projects/<id>/releases/<uuid>/general.json` in a private S3 bucket. A conditional PUT
activates it by changing `projects/<id>/current.json`. Conflicts require a fresh review.
A failed activation can leave an unused snapshot. Old releases are retained.

The PostgreSQL container runs [the schema](database/001-projects.sql) and
[local role setup](database/local-role.sql) on first initialization. For an external database,
apply the schema once using a migration account and grant Studio the same table permissions as
the local role. Use a pooled TLS connection URL suitable for your provider. No legacy JSON files
are imported automatically.

Set these variables in the server environment for external services. Never use public client variables.

| Variable                                                                   | Studio                                | Delivery                      |
| -------------------------------------------------------------------------- | ------------------------------------- | ----------------------------- |
| `DATABASE_URL`                                                             | Restricted PostgreSQL login           | Do not set                    |
| `SPATIAL_PROJECT_ID`                                                       | Selected in the UI                    | Required, initially `default` |
| `S3_BUCKET`, `AWS_REGION`                                                  | Published content bucket              | Same bucket                   |
| `S3_ENDPOINT`                                                              | Optional path-style endpoint          | Same endpoint, omit for AWS   |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, optional `AWS_SESSION_TOKEN` | Publisher credentials                 | Separate read credentials     |
| `STUDIO_LOCAL_EDITING`                                                     | Local Node build only, set by Compose | Do not set                    |

When keys are omitted the AWS SDK uses its standard server credential chain. Prefer temporary
workload credentials. Do not store connection strings or access keys in project records.
The local reader can read published objects across the development bucket. In production scope
each Delivery identity to GetObject under its own project prefix. Studio needs GetObject and
PutObject for releases. Use a dedicated bucket per installation. The provider must support
conditional writes with If-Match and If-None-Match. On AWS S3, absent objects may return
[403 without ListBucket](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetObject.html).
Publish before bringing a read-only site online or allow appropriate listing on a dedicated bucket.
The app treats access errors as failures, never as an empty release.

For Vercel, use the app workspace as the root directory and include the shared files outside it.
The build selects the Vercel adapter when `VERCEL=1` and the Node adapter otherwise.
Configure server secrets separately per app and environment. Delivery needs only S3 and its project
ID. Keep Studio private on the development machine until authentication is implemented.

## Repository

| Workspace                | Responsibility                                                |
| ------------------------ | ------------------------------------------------------------- |
| `apps/studio`            | Private SvelteKit editor, project selection and draft API     |
| `apps/delivery`          | Independent SvelteKit server for one project's published data |
| `packages/core`          | Shared content types and validation                           |
| `packages/content-api`   | HTTP handlers shared by both apps                             |
| `packages/storage`       | PostgreSQL projects and S3 releases                           |
| `packages/publishing`    | Snapshot creation and conditional activation                  |
| `packages/analytics-api` | Append-only interface for a future event sink                 |

## Verify

```sh
npm run format:check
npm run check
npm test
npm run test:integration
npm run build
```

Integration tests start an isolated Compose project on ports 25432 and 28333, exercise real
PostgreSQL and S3 operations and remove only the test containers and volumes.
