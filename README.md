# Spatial Studio

A headless CMS for websites and spatial content. This development branch supports multiple
projects, names, content languages, draft editing, reviewable releases and invite-only Studio
accounts. The media library supports localized images, videos and audio. Analytics is pending.

## Cloud development

Use Node.js 24 and npm 11. Run commands from the repository root. Both SvelteKit apps run
locally against **two separate Neon Postgres projects**. No local database, object server
or Docker daemon is required.

**Keep the dev server on loopback.** Studio requires a session for pages, form actions and draft
API calls. Login, invitation acceptance and health checks are public. Delivery runs independently.

### First installation

1. Run `npm ci`.
2. Create two fresh, dedicated Neon projects. Use the same region for Studio and Delivery.
   Each Neon project can hold multiple CMS sites.
3. In a private shell, supply the direct owner URLs as `STUDIO_ADMIN_URL` and
   `DELIVERY_ADMIN_URL`. Keep them out of source control and application environments.
4. Run `npm run setup` **once**. It provisions the schemas and restricted login roles,
   then writes per-app pooled connections with `sslmode=verify-full` and channel binding.
   Remove both admin variables from the shell before starting the apps. Setup also generates
   independent `BETTER_AUTH_SECRET` and `STUDIO_SETUP_TOKEN` values in `apps/studio/.env.local`.

Setup is a bootstrap for empty databases. It refuses to overwrite existing app files or roles.
These are independent databases. If provisioning fails partway through, inspect the created
objects before retrying. For an existing installation supply the app variables below directly.
No local development data or old S3 releases are imported.

### Studio accounts

For an existing pre-auth installation, apply [the Studio migration](database/002-studio-auth.sql)
once as the Studio database owner. Generate two independent random values of at least 32 bytes
each for the Studio variables above. Never set them in Delivery. Back up the Studio database and
server secrets separately. A fresh `npm run setup` already includes this migration.

1. Open `/login` in Studio. Enter the setup token, your name, email and a password of at least
   15 characters. Once the first account exists the setup flow closes. Remove
   `STUDIO_SETUP_TOKEN` from the configuration afterwards. Keep `BETTER_AUTH_SECRET` stable.
2. Under **Users**, confirm your password to create an invitation. Send the one-time link privately
   to the intended recipient. It grants access to the specified email identity without an email
   verification service. Links expire after 48 hours and can be replaced or revoked. A loopback link
   only works on the Studio host. Open it in a signed-out browser with JavaScript enabled.
3. All active users can edit and publish every project and manage other accounts. Deactivation
   ends the user's sessions and cancels outstanding invitations they issued. Self-deactivation
   is blocked. Open your profile in the sidebar to change your name or password, view sessions
   and sign out other devices. There is no password recovery by email or second factor yet.

Studio uses Better Auth through server actions. No general sign-up API is mounted.
Session cookies are HTTP-only and sessions are checked against Studio Postgres. Studio records
the editor of each project creation, draft revision and publication. Author data stays in Studio.
Delivery commits releases independently. If writing the author record fails after publication,
Studio reports this separately.

Remote access is off by default. For a trusted HTTPS deployment, set `STUDIO_ORIGIN` to the
exact external origin, without a trailing slash. Configure the Node adapter's `ORIGIN` to match.
Keep the editor on a private network until your deployment has additional access protection.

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

The database setup is independent of object storage. Use two private R2 buckets. Studio reads
and writes originals and published files using separate credentials. Delivery can only read
the published bucket. Existing installations must apply [003-studio-images.sql](database/003-studio-images.sql)
to Studio and [002-delivery-images.sql](database/002-delivery-images.sql) to Delivery once as
the respective owners. For video support, then run [004-studio-videos.sql](database/004-studio-videos.sql)
in Studio and [003-delivery-videos.sql](database/003-delivery-videos.sql) in Delivery. For audio, follow with [005-studio-audio.sql](database/005-studio-audio.sql)
in Studio and [004-delivery-audio.sql](database/004-delivery-audio.sql) in Delivery. Fresh
installations include these migrations. Existing releases start with empty lists for new media types.

| App environment file       | Variable prefix | Target            | Access                 |
| -------------------------- | --------------- | ----------------- | ---------------------- |
| `apps/studio/.env.local`   | `MEDIA_S3_`     | Studio originals  | R2 Object Read & Write |
| `apps/studio/.env.local`   | `PUBLISH_S3_`   | Delivery releases | R2 Object Read & Write |
| `apps/delivery/.env.local` | `MEDIA_S3_`     | Delivery releases | R2 Object Read only    |

For each connection, append `ENDPOINT`, `REGION`, `BUCKET`, `ACCESS_KEY_ID` and
`SECRET_ACCESS_KEY` to the prefix. For example, `MEDIA_S3_ENDPOINT` is the HTTPS origin
of the S3 service, without a bucket path. The client uses path-style requests.
Write access includes deletion. Object keys such as
`projects/<project-id>/media/<asset-uuid>` organize files, but do not enforce permissions
between sites in a shared bucket. Check project access before serving objects or signing URLs.

#### Configure Cloudflare R2 for media

1. [Activate R2](https://developers.cloudflare.com/r2/get-started/) and create two private
   Standard buckets such as `spatial-originals-dev` and `spatial-published-dev`. Choose [EU jurisdiction](https://developers.cloudflare.com/r2/reference/data-location/)
   for EU storage. Keep the public development URL and custom domains disabled for development.
2. Create [three R2 tokens](https://developers.cloudflare.com/r2/api/tokens/) with the permissions
   in the table. Limit each to its own bucket. Use the S3 Access Key ID and Secret Access Key
   shown once for each token. Neither app needs admin permissions.
3. Stop both apps. Supply the following setup variables
   in a private shell or secret manager. Keep them out of source control and shell history.

   | Setup variable                                                 | Value                                                            |
   | -------------------------------------------------------------- | ---------------------------------------------------------------- |
   | `R2_ACCOUNT_ID`                                                | Cloudflare account ID                                            |
   | `R2_ORIGINALS_BUCKET`                                          | Private originals bucket name                                    |
   | `R2_ORIGINALS_ACCESS_KEY_ID`, `R2_ORIGINALS_SECRET_ACCESS_KEY` | Studio originals S3 keys                                         |
   | `R2_BUCKET`                                                    | Release bucket name                                              |
   | `R2_JURISDICTION`                                              | `eu` for EU jurisdiction or `default` for an unrestricted bucket |
   | `R2_PUBLISH_ACCESS_KEY_ID`, `R2_PUBLISH_SECRET_ACCESS_KEY`     | Publisher's S3 keys                                              |
   | `R2_READ_ACCESS_KEY_ID`, `R2_READ_SECRET_ACCESS_KEY`           | Reader's S3 keys                                                 |

4. Run `npm run setup:r2`. It tests both stores before replacing the three storage connections
   in the existing app files. It uses S3 region `auto` and selects the endpoint for the bucket
   jurisdiction. It does not copy files, remove existing buckets, revoke old tokens or configure
   a CDN. Migrate existing media separately before switching. Clear the setup variables and restart.

When retaining an existing S3-compatible originals bucket, omit all three `R2_ORIGINALS_*`
variables. The setup script will preserve the Studio originals connection.

Run `npm run test:storage` from the repository root to verify both private buckets.
This live test writes a small random test object to each bucket, checks partial downloads
and denied access, then removes the objects and checks that they are gone.

## Image library

In **Media**, add a named image with one or more single-frame JPEG, PNG, WebP or AVIF
files. Supply variants manually. Studio detects type and dimensions from the file and keeps
the bytes unchanged, including embedded metadata such as location. Remove sensitive metadata
before uploading. Limits are 50 megapixels and 20 MiB per file, 30 MiB per save, 24 variants
per motif. Set `BODY_SIZE_LIMIT=132M` on Node Studio servers. Hosting platforms may impose
smaller request or response limits. Compose sets the Node limit automatically.

Save the default image first. For another language, translate individual fields or uncheck
**Use the default image and focal point** to supply a complete replacement set of files.
An unchecked text field inherits its default. A checked field may be intentionally blank.
When the project default language changes, its translation becomes the new default and the previous version remains available. Clear explicit translations before removing a language. Set the focus by clicking the preview or entering percentages. The API returns fractions.

## Video library

Use **Media → Add video**. Choose a YouTube URL or ID, or upload MP4 and WebM files
(up to 128 MiB per save, 12 variants per language). Each file must have a readable video track.
Variants should have the same timeline. Duration differences above half a second are rejected.
Studio reads dimensions, duration, approximate bitrate and the video codec without transcoding.
Playback depends on browser codec support. YouTube videos are referenced by ID, never downloaded.
A poster references an existing project image. Clear poster references before removing that image.

Add optional chapter titles with increasing start times in seconds, beginning at zero.
For an uploaded video you can seek in the preview and add a chapter at that position.
A language may reuse the default asset and translate individual chapter labels, or supply a
different file or YouTube source with its own timeline. For a localized file video, pass
`asset.chapters` to Page Sections' `VideoChaptersSection` together with the selected file,
localized poster and label. The section controls presentation and playback.

## Audio library

Use **Media → Add audio** to upload MP3, M4A, WAV, Ogg or FLAC files. Enter a name, preview
the recording, then save the draft. Studio reads the audio track and records its codec, sample
rate in Hz, channel count, duration in seconds, approximate bitrate in bits per second and file
size in bytes. Files retain their original encoding. Browser playback depends on codec support.

Supply up to 12 variants per language and 128 MiB per save. Use the same recording for all
variants in one language. Their durations must match within half a second. To replace a variant,
mark the old one for removal and select its replacement before saving. Add optional chapters
starting at zero. Translate the title, description and chapter labels independently, or uncheck
**Use the default recording and chapter times** to upload another recording with its own timeline.

## Review and publish

Open **Publish** to compare saved changes with the active release. Expand an item to see
production and draft values. Select project settings, images, videos and audio individually or
together. Confirm **Publish selected** to activate a new snapshot. The first release needs
project settings. Keep changes to a default language together with the related media.
Poster references and translations must be valid in the resulting snapshot.

**Discard selected** restores the selected draft entries from production, removes new
unpublished drafts and restores draft deletions. This operation cannot be undone. Before
the first publication, only media changes can be discarded. Other draft changes and the
active release are unaffected. A stale revision or release requires a fresh review.
Studio copies new file IDs before activating the snapshot. Only variants referenced by the
active release are accessible via Delivery. Removal takes effect publicly on the next publish.
There is no physical garbage collection of old or abandoned objects yet. Keep both buckets
private. The app serves files directly, without CDN setup or automatic transcoding.

- `GET /api/v1/content/media?type=image&search=forest&tag=hero&limit=20&offset=0` lists images.
- `GET /api/v1/content/media?type=audio&lang=de` returns audio with localized chapters and file URLs.
- `GET /api/v1/content/media?type=video&lang=de&expand=poster` returns videos with localized posters.
- `GET /api/v1/content/media/{id}` returns the default and all stored translations.
- Add `lang=de` to a list or detail request to resolve text and assets for a project language.
- Fetch the returned variant URLs directly. Studio URLs require an authenticated session.
- File URLs support one byte range per request, including suffix and open-ended ranges.
- In **Developer**, choose **Media** and use **Apply** to update optional filters. Switch between
  **Raw JSON** and **Tree** for any response. Expand individual branches or expand and
  collapse all. Copy always copies the entire JSON response.

## Test the Content APIs

Open **Developer** in Studio. Select **Authoring** for saved drafts or **Production** for the
published release. Changing the environment or endpoint makes a new GET request. **Send request**
repeats it and shows the HTTP status, server-side duration and response body. The production
response includes the active release ID when the project has been published.

- [Studio OpenAPI](http://127.0.0.1:5173/api/v1/content/openapi.json) uses the Studio session and
  supports the `project` query parameter.
- [Delivery OpenAPI](http://127.0.0.1:5174/api/v1/content/openapi.json) describes the read-only
  endpoint for the project bound to that deployment.

Local development maps `default` to the Delivery app on port 5174. For a deployment, set
`DELIVERY_ORIGINS` on Studio to a JSON object mapping each project ID to its public HTTPS origin,
for example `{"default":"https://content.example.org"}`. Add one entry per additional project.
Studio only sends requests to configured services, without Studio cookies. Delivery reports
`X-Spatial-Project` and `X-Spatial-Release` on successful reads. Studio rejects a mismatched
project. Compose uses `DELIVERY_INTERNAL_ORIGIN` for the default project's server-to-server
request and the public origin for browser links.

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

In the Delivery database, select the `delivery` schema. The `delivery.current_general` view
filters by login and normally returns no rows to the database owner. As the owner, inspect the
current publication directly in the SQL editor with this read-only query.

```sql
SELECT r.project_id, r.id AS release_id, r.published_at, r.general -> 'languages' AS languages
FROM delivery.live AS l
JOIN delivery.releases AS r ON r.project_id = l.project_id AND r.id = l.release_id
WHERE l.project_id = 'default';
```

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

After building, `npm run test:auth` starts the Node build on loopback port 5186 using only
`TEST_STUDIO_URL` and `TEST_PUBLISH_URL`. Use a separate disposable pair of migrated branches
with no Studio users. This test provisions accounts, edits a project and revokes sessions.
