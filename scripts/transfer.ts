import { readFileSync, writeFileSync } from 'node:fs';
import { db, transaction, readerRole } from '../src/lib/server/db.ts';
import {
  activate,
  prepare,
  reindex,
  registerFiles,
  type Selection
} from '../src/lib/server/publication.ts';
import { digest, freeze, identity, requireValue, type Client } from '../src/lib/server/records.ts';
import { locales } from '../src/lib/content.ts';
import { bytes } from '../src/lib/server/media.ts';
import type { Address } from '../src/lib/routes.ts';

type Seeds = Record<string, { id: string; hash: string; share?: string }>;
const [phase, source, file] = process.argv.slice(2);
const catalogue =
  source && source !== '-' ? JSON.parse(readFileSync(source, 'utf8')) : { format: 1, pages: [] };
requireValue(catalogue.format === 1 && Array.isArray(catalogue.pages), 'Katalogformat prüfen');
const seeds: Seeds = file && phase !== 'export' ? JSON.parse(readFileSync(file, 'utf8')) : {};
const failed = (step: string) =>
  process.env.STUDIO_INSTANCE !== 'local' && process.env.STUDIO_INTERRUPT === step;
async function inspect(c: Client) {
  const documents = (await c.query('SELECT * FROM documents ORDER BY id')).rows;
  const revisions = (await c.query('SELECT * FROM document_revisions ORDER BY id')).rows;
  const live = (await c.query('SELECT * FROM published_documents ORDER BY document_id,locale')).rows;
  const imports = (await c.query('SELECT * FROM blog_imports ORDER BY document_id')).rows;
  const assets = (await c.query('SELECT * FROM assets ORDER BY id')).rows;
  for (const a of assets) await bytes(a);
  for (const d of documents) {
    const pair = live.filter((p) => p.document_id === d.id);
    requireValue(
      !pair.length
        ? !d.released_version
        : pair.length === 2 &&
            locales.every((l) =>
              pair.some(
                (p) =>
                  p.locale === l &&
                  p.post.id === d.id &&
                  p.post.slug === p.slug &&
                  p.revision_id === pair[0].revision_id
              )
            ) &&
            revisions.some(
              (r) =>
                r.id === pair[0].revision_id &&
                r.document_id === d.id &&
                r.version === d.released_version
            ),
      'Abweichende Veröffentlichung ' + d.id
    );
  }
  const hash = digest([
    documents,
    revisions,
    live,
    imports,
    assets.map(({ media_id, media_kind, blocked_at, ...a }) => a),
    catalogue
  ]);
  return { documents, revisions, live, assets, hash };
}
async function run() {
  if (phase === 'export') {
    const rows = (
      await db.query(
        "SELECT origin,source_key,id,source_hash,(SELECT path FROM route_claims WHERE document_id=i.id AND namespace='go') share FROM content_items i ORDER BY id"
      )
    ).rows;
    writeFileSync(
      file,
      JSON.stringify(
        Object.fromEntries(
          rows.map((x) => [
            x.origin + ':' + x.source_key,
            { id: x.id, hash: x.source_hash, share: x.share ?? undefined }
          ])
        )
      ),
      { flag: 'wx', mode: 0o600 }
    );
    return;
  }
  requireValue(
    ['plan', 'map', 'prepare', 'verify', 'switch'].includes(phase),
    'plan | map | prepare | verify | switch | export'
  );
  await transaction(async (c) => {
    if (phase === 'plan') await c.query('SET TRANSACTION READ ONLY');
    else await c.query('SELECT pg_advisory_xact_lock(40404)');
    const job = (await c.query("SELECT to_regclass('takeovers') t")).rows[0].t
      ? (await c.query("SELECT * FROM takeovers WHERE name='v03'")).rows[0]
      : null;
    if (job?.switched && phase !== 'plan') {
      console.log('Bereits aktiviert', job.release_id);
      return;
    }
    const { documents, revisions, live, assets, hash } = await inspect(c);
    if (phase === 'plan') {
      const mapped = (await c.query("SELECT to_regclass('content_items') t")).rows[0].t
        ? (await c.query('SELECT origin,source_key,id FROM content_items')).rows
        : [];
      console.log(
        JSON.stringify({
          hash,
          documents: documents.map((d) => ({
            key: d.id,
            kind: 'post',
            version: d.version,
            live: d.released_version,
            hash: digest(d.draft)
          })),
          revisions: revisions.map((r) => [r.document_id, r.version, r.id, digest(r.snapshot)]),
          files: assets.map((a) => [a.id, a.digest, !!a.released_at]),
          mapped,
          catalogue: catalogue.pages.length
        })
      );
      return;
    }
    requireValue(!job || job.source_hash === hash, 'Quelle geändert. Neu planen.');
    if (phase === 'map') {
      await c.query("INSERT INTO takeovers(name,source_hash) VALUES('v03',$1) ON CONFLICT DO NOTHING", [
        hash
      ]);
      for (const d of documents)
        await identity(c, 'post', d.id, d.draft, d.version, 1, 'post', seeds['post:' + d.id]);
      for (const page of catalogue.pages)
        await identity(c, 'catalog', page.id, page, 1, 2, 'catalog', seeds['catalog:' + page.id]);
      await registerFiles(c, seeds);
      return;
    }
    requireValue(job, 'Zuerst map');
    if (phase === 'prepare') {
      if (job.release_id) return;
      const items = (await c.query('SELECT * FROM content_items')).rows;
      const selection: Selection[] = items
        .filter((d) => d.kind === 'catalog')
        .map((d) => ({ id: d.id, version: d.version }));
      const history: Address[] = [];
      for (const doc of items) {
        const seed = seeds[doc.origin + ':' + doc.source_key];
        if (!seed?.share) continue;
        requireValue(
          doc.id === seed.id &&
            doc.source_hash === seed.hash &&
            (doc.kind === 'catalog' || live.some((p) => p.document_id === doc.source_key)),
          'Ungeprüfte Schlüsselzuordnung'
        );
        history.push({ namespace: 'go', path: seed.share, document_id: doc.id, source: 'rehearsal' });
      }
      for (const r of revisions) {
        const doc = items.find((i) => i.kind === 'post' && i.source_key === r.document_id);
        requireValue(doc, 'Zuordnung fehlt ' + r.document_id);
        await freeze(c, { ...doc, draft: r.snapshot, version: r.version, format: 1 }, r);
        const paths = r.snapshot.slugs;
        for (const locale of locales) {
          const path = paths[locale];
          for (const namespace of [locale, 'neutral'])
            history.push({ namespace, path, document_id: doc.id, source: 'Revision ' + r.id });
        }
        if (live.some((p) => p.revision_id === r.id))
          selection.push({ id: doc.id, version: doc.version, revision: r.id });
      }
      if (selection.length) {
        const id = await prepare(c, selection, {
          initial: true,
          history,
          interrupt: failed('members') ? 'members' : undefined
        });
        await c.query("UPDATE takeovers SET release_id=$1 WHERE name='v03'", [id]);
      }
      await reindex(c);
      return;
    }
    requireValue(job.release_id || (!live.length && !catalogue.pages.length), 'Zuerst prepare');
    if (phase === 'verify') {
      requireValue(
        (await c.query('SELECT 1 FROM assets WHERE media_id IS NULL')).rowCount === 0,
        'Medienzuordnung fehlt'
      );
      if (job.release_id) {
        requireValue(
          (
            await c.query(
              'SELECT * FROM releases WHERE id=$1 AND sealed_at IS NOT NULL AND digest=release_manifest(id)',
              [job.release_id]
            )
          ).rowCount,
          'Ungültiges Manifest'
        );
        requireValue(
          !(
            await c.query(
              'SELECT 1 FROM release_files f JOIN assets a ON a.id=f.file_id WHERE f.release_id=$1 AND a.released_at IS NULL AND f.role IS NOT NULL',
              [job.release_id]
            )
          ).rowCount,
          'Private Datei würde sichtbar'
        );
      }
      await c.query("UPDATE takeovers SET validated=true WHERE name='v03'");
      return;
    }
    requireValue(job.validated, 'Validierung fehlt');
    if (job.release_id) await activate(c, job.release_id, failed('commit'));
    await installViews(c);
    await c.query("UPDATE takeovers SET switched=true WHERE name='v03'");
  });
  if (failed('media') && phase === 'map') throw Error('interrupt: media');
}
export async function installViews(c: Client) {
  await c.query(readFileSync('migrations/005_delivery.sql', 'utf8'));
  await c.query(
    'GRANT SELECT ON delivery_routes,delivery_articles,delivery_images,delivery_posts TO ' + readerRole
  );
  await c.query("INSERT INTO migrations(name) VALUES('005_delivery.sql')");
}
try {
  await run();
} finally {
  await db.end();
}
