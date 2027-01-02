# Spatial Studio

Spatial Studio is a self-hosted headless CMS for websites and spatial content.
This development branch starts with one local project and a working draft-to-release flow
for the project name and content languages.

**Local development only.** Studio has no user accounts yet. Keep it on loopback.
Anyone with access can read drafts. Local editing is for a trusted development computer.
Do not expose either development server through a public proxy or tunnel.

## Run with Node.js

Use Node.js 24 and npm 11. Run all commands from the repository root.

```sh
npm ci
npm run dev
```

Open [Studio](http://127.0.0.1:5173) and [Delivery](http://127.0.0.1:5174).
Use `npm run dev:studio` or `npm run dev:delivery` to run a single app.

## Run with Docker Compose

Docker Compose builds both images from this checkout. No database or credentials are required.
Optionally copy `.env.example` to `.env` to change the host ports.

```sh
docker compose up --build --wait
```

Open [Studio](http://127.0.0.1:3000) and [Delivery](http://127.0.0.1:3001).
Use the exact Studio origin for form submissions. Stop with `docker compose down`.
Named volumes keep the data across restarts. The Compose volumes and local npm files are independent.

## Try a publication

1. Change the project name under **General**. Add a language such as `de` and save the draft.
2. Open **Developer** to inspect Studio's `GET /api/v1/content/general`.
3. Open the same path on Delivery. An empty store returns HTTP 404.
4. Return to **General**, review the saved settings and publish. Reload the Delivery endpoint.
5. Save another draft. Delivery keeps serving the previous release, even if Studio stops.

Both apps provide `GET /health`. Delivery has no editor, draft access or content write routes.
Other navigation items are placeholders. Authentication, multiple projects, media storage,
analytics collection and remote publishing are still pending.

## Repository

| Workspace                | Responsibility                                             |
| ------------------------ | ---------------------------------------------------------- |
| `apps/studio`            | Private SvelteKit editor, local form actions and draft API |
| `apps/delivery`          | Independent SvelteKit Node server for published data       |
| `packages/core`          | Shared content types and validation                        |
| `packages/content-api`   | HTTP handlers shared by both apps                          |
| `packages/storage`       | File storage with separate read and write entry points     |
| `packages/publishing`    | Versioned JSON releases and activation                     |
| `packages/analytics-api` | Append-only interface for a future event sink              |

The apps bundle the private TypeScript workspaces during the Vite build.
Studio reads and writes `general.json` in the draft directory. Until the first save it uses
in-memory defaults. Publishing writes a new `releases/<id>/general.json` before replacing
`current.json` in the same filesystem. Only Studio can write to the published volume.
There is no automatic deletion of older releases.

| Server environment variable | Default for npm workspace commands                                                    |
| --------------------------- | ------------------------------------------------------------------------------------- |
| `SPATIAL_DRAFT_DIR`         | `.local/drafts` at the repository root, Studio only                                   |
| `SPATIAL_PUBLISHED_DIR`     | `.local/published` at the repository root, both apps                                  |
| `STUDIO_LOCAL_EDITING`      | Off in the Node build. Enabled by the local Compose setup and Vite development server |

Use absolute paths when overriding the directories. Each app runs with its workspace as
the working directory. File storage assumes a single Studio instance on a local disk.
The host and origin checks for form actions do not authenticate users.

## Verify

```sh
npm run format:check
npm run check
npm test
npm run build
```

The tests use temporary directories. The two Node builds are written to the respective
`apps/*/build` directories.
