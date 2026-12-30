import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { db, database, checkConfig, transaction } from '../src/lib/server/db.ts';
import { persistImage, type Stored } from '../src/lib/server/media.ts';
import {
  canonicalLinks,
  draftLookup,
  identity,
  digest as digestIdentity
} from '../src/lib/server/records.ts';
import { publish, saveBlog } from '../src/lib/server/publication.ts';
import { ContentError, type Draft } from '../src/lib/content.ts';
import { source, requireValid, type Candidate } from './source.ts';

type Plan = {
  id: string;
  state: 'neu' | 'identisch' | 'lokal geändert' | 'Konflikt' | 'Fehler';
  action: 'anlegen' | 'veröffentlichen' | 'behalten';
  fields: string[];
  item?: Candidate;
};
type Existing = {
  id: string;
  draft: Draft;
  version: number;
  released_version: number | null;
  snapshot: Draft | null;
  pilot: boolean;
};
function message(error: unknown) {
  if (error instanceof ContentError) return error.message;
  if (error instanceof SyntaxError) return 'Ungültiges JSON';
  return (
    'Verarbeitung fehlgeschlagen (' +
    String((error as NodeJS.ErrnoException).code ?? 'Eingabedaten prüfen') +
    ')'
  );
}
const args = process.argv.slice(2);
const apply = args[0] === '--apply';
async function run() {
  requireValid(
    (apply || args[0] === '--dry-run') && args.length <= 3,
    'Aufruf: npm run import:blog -- --dry-run|--apply [Quelle] [Stichtag mit Zeitzone]'
  );
  const cutoff = args[2] ? Date.parse(args[2]) : Date.now();
  requireValid(
    Number.isFinite(cutoff) && cutoff <= Date.now() && (!args[2] || /(Z|[+-]\d\d:\d\d)$/.test(args[2])),
    'Ungültiger oder zukünftiger Stichtag'
  );
  checkConfig();
  const schema = (await db.query("SELECT to_regclass('blog_imports') AS imports")).rows[0].imports;
  requireValid(!apply || schema, 'Zuerst npm run migrate ausführen');
  const root = await realpath(args[1] ?? '../bergjohann-com');
  const stored = (await db.query<Stored>('SELECT * FROM assets ORDER BY created_at,id')).rows;
  const repo = await source(root, cutoff, stored);
  const docs = (
    await db.query<Existing>(`SELECT d.*,r.snapshot,(
 SELECT count(*)=2 FROM assets a WHERE a.created_at=d.updated_at AND a.name IN ('day.webp','night.webp')
 AND '/private/'||a.id::text IN (d.draft#>>'{image,src}',d.draft#>>'{image,srcDark}')) AS pilot
 FROM documents d LEFT JOIN document_revisions r ON r.document_id=d.id AND r.version=d.released_version`)
  ).rows;
  const provenance = new Map<string, string>(
    schema
      ? (await db.query('SELECT * FROM blog_imports')).rows.map((row) => [
          row.document_id,
          row.source_digest
        ])
      : []
  );
  const paths = new Map<string, Set<string>>();
  function register(id: string, slug: string) {
    const owners = paths.get(slug) ?? new Set<string>();
    owners.add(id);
    paths.set(slug, owners);
  }
  for (const d of docs) for (const slug of Object.values(d.draft.slugs)) register(d.id, slug);
  for (const row of (await db.query('SELECT document_id,slug FROM published_documents')).rows)
    register(row.document_id, row.slug);
  const plans: Plan[] = [];
  for (const name of repo.files) {
    const plan: Plan = { id: name.slice(0, -5), state: 'neu', action: 'behalten', fields: [] };
    plans.push(plan);
    try {
      const item = await repo.load(name);
      plan.item = item;
      const { draft } = item;
      for (const slug of Object.values(draft.slugs)) register(draft.id, slug);
      const current = docs.find((doc) => doc.id === draft.id);
      if (!current) {
        plan.action = item.visible ? 'veröffentlichen' : 'anlegen';
        continue;
      }
      const previous = provenance.get(draft.id);
      const lookup = await transaction((c) => draftLookup(c));
      if (lookup.keys.has(draft.id))
        Object.assign(draft, canonicalLinks(draft, lookup.keys.get(draft.id)!, lookup));
      const fields = repo.diff(current.draft, draft);
      if (current.snapshot)
        fields.push(...repo.diff(current.snapshot, draft).map((k) => 'Freigabe.' + k));
      if (previous && previous !== item.digest) fields.push('Quelle');
      if (current.released_version && !item.visible) fields.push('Status');
      plan.fields = fields;
      if (fields.length) {
        plan.state =
          (previous && previous !== item.digest) || current.version === 1
            ? 'Konflikt'
            : 'lokal geändert';
        continue;
      }
      plan.state = 'identisch';
      if (current.released_version || !item.visible) continue;
      // The legacy importer created both named assets and the version-1 pilot in one transaction.
      if (
        current.version === 1 &&
        (previous === item.digest || (current.pilot && draft.id === 'blog-relaunch'))
      ) {
        plan.action = 'veröffentlichen';
        plan.item = { ...item, draft: current.draft };
      } else {
        plan.state = 'Konflikt';
        plan.fields.push('Importzustand nicht belegt');
      }
    } catch (error) {
      plan.state = 'Fehler';
      plan.fields = [message(error)];
    }
  }
  for (const p of plans) {
    if (p.item && Object.values(p.item.draft.slugs).some((s) => paths.get(s)!.size > 1)) {
      p.state = 'Konflikt';
      p.fields.push('slugs');
      p.action = 'behalten';
    }
  }
  const extra = docs.filter((d) => !plans.some((p) => p.id === d.id)).map((d) => d.id);
  const planned = new Set(stored.map((a) => a.digest));
  const report = plans.map(({ item, ...plan }) => {
    let added = 0;
    if (item && plan.action !== 'behalten')
      for (const image of item.files)
        if (!planned.has(image.digest)) {
          planned.add(image.digest);
          added++;
        }
    return {
      ...plan,
      visible: item?.visible,
      references: item?.references,
      unique: item?.files.length,
      newFiles: added
    };
  });
  console.log(
    JSON.stringify(
      { mode: args[0], source: root, database, cutoff: new Date(cutoff).toISOString(), extra, report },
      null,
      2
    )
  );
  let failed = plans.filter((p) => p.state === 'Fehler').length;
  if (apply)
    for (const plan of plans) {
      if (!plan.item || plan.action === 'behalten') continue;
      const { draft, digest, files } = plan.item;
      try {
        await transaction(async (client) => {
          await client.query('LOCK TABLE documents IN SHARE ROW EXCLUSIVE MODE');
          const row = (
            await client.query('SELECT version,released_version,draft FROM documents WHERE id=$1', [
              draft.id
            ])
          ).rows[0];
          requireValid(
            plan.state === 'neu'
              ? !row
              : row?.version === 1 && !row.released_version && !repo.diff(row.draft, draft).length,
            'Stand seit Prüfung geändert'
          );
          const slugs = Object.values(draft.slugs);
          const taken = await client.query(
            `SELECT 1 FROM documents WHERE id<>$1 AND
 (draft#>>'{slugs,de}'=ANY($2) OR draft#>>'{slugs,en}'=ANY($2))
 UNION ALL SELECT 1 FROM published_documents WHERE document_id<>$1 AND slug=ANY($2)`,
            [draft.id, slugs]
          );
          requireValid(!taken.rowCount, 'Slug inzwischen belegt');
          if (!row) {
            for (const file of files) {
              const match = (
                await client.query(
                  'SELECT id FROM assets WHERE digest=$1 ORDER BY created_at,id LIMIT 1',
                  [file.digest]
                )
              ).rows[0];
              if (!match) await persistImage(file, client, true);
              else requireValid(match.id === file.asset.id, 'Medienbestand seit Prüfung geändert');
            }
            const lookup = await draftLookup(client);
            const id = (await client.query('select uuidv7() id')).rows[0].id;
            lookup.keys.set(draft.id, id);
            for (const l of ['de', 'en'] as const)
              if (!lookup.claims.has(l + ':' + draft.slugs[l]))
                lookup.claims.set(l + ':' + draft.slugs[l], id);
            Object.assign(draft, canonicalLinks(draft, id, lookup));
            await identity(client, 'post', draft.id, draft, 1, 2, 'post', {
              id,
              hash: digestIdentity(['post', 'post', draft.id, draft, 1])
            });
            await client.query('INSERT INTO documents(id,draft) VALUES($1,$2)', [draft.id, draft]);
            await client.query('INSERT INTO blog_imports VALUES($1,$2)', [draft.id, digest]);
          }
          if (plan.action === 'veröffentlichen') await publish(client, draft, 1);
          else await saveBlog(client, draft, 1);
        });
        console.log(draft.id, plan.action, 'OK');
      } catch (e) {
        failed++;
        console.error(plan.id, message(e));
      }
    }
  if (failed) process.exitCode = 1;
}
try {
  await run();
} catch (error) {
  console.error(message(error));
  process.exitCode = 1;
} finally {
  await db.end();
}
