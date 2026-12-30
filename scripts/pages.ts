// Offline importer. Only read JSON and the captured site responses, never execute a checkout.
import { readFileSync, realpathSync } from 'node:fs';
import { join, basename } from 'node:path';
import { isDeepStrictEqual as same } from 'node:util';
import { db, transaction } from '../src/lib/server/db.ts';
import {
  requireValue,
  change,
  original,
  digest,
  canonicalLinks,
  draftLookup,
  type Item
} from '../src/lib/server/records.ts';
import { prepare, activate, reindex, state } from '../src/lib/server/publication.ts';
import { locales, type Fields } from '../src/lib/content.ts';

const [mode, website, dir, pilot, inject] = process.argv.slice(2);
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
async function main() {
  requireValue(
    ['--plan', '--apply'].includes(mode) && pilot && dir && website,
    'pages --plan|--apply <copy> <directory> <pilot key>'
  );
  const root = realpathSync(website);
  requireValue(basename(root) === 'bergjohann-com-studio-test', 'Unabhängige Testkopie angeben');
  const data = join(root, 'src/lib/server/data');
  const source = (file: string) => read(join(data, file + '.json'));
  const pages: Fields[] = source('pages/index').map((id: string) => {
    requireValue(/^[a-z0-9-]+$/.test(id), 'Schlüssel prüfen');
    const p = source('pages/' + id + '.page');
    requireValue(p.id === id, 'Seite ' + id);
    return p;
  });
  const models: Fields[] = source('bricks/models');
  const catalogue: Fields[] = read(join(dir, 'catalog.json')).pages;
  const site = locales.map((l) => read(join(dir, 'site-' + l + '.json')));
  const signature = digest([pages, models, catalogue, site, pilot]);
  await transaction(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(40404)');
    const job = (await c.query("SELECT * FROM page_imports WHERE name='pages'")).rows[0];
    const items: Item[] = (
      await c.query("SELECT * FROM content_items WHERE kind='catalog' ORDER BY id FOR UPDATE")
    ).rows;
    const byKey = new Map(items.map((x) => [x.source_key, x]));
    const claimed = (await c.query('SELECT namespace,path,document_id FROM route_claims')).rows;
    const issues: string[] = [];
    for (const entry of catalogue) {
      const item = byKey.get(entry.id);
      if (!item || !same(original(item), entry)) issues.push(entry.id + ' · Katalogdaten');
      else
        for (const l of locales)
          if (
            !claimed.some(
              (r) => r.namespace === l && r.path === entry.slugs[l] && r.document_id === item.id
            )
          )
            issues.push(entry.id + ' · ' + l + ' · Adressbestand');
    }
    requireValue(
      byKey.has(pilot) &&
        items.length === catalogue.length &&
        items.length === pages.length + models.length &&
        !issues.length,
      'Katalogkonflikt ' + issues.join(', ')
    );
    if (job) {
      requireValue(job.source_hash === signature, 'Quelle geändert');
      console.log('Unverändert', job.release_id);
      return;
    }
    const index = await draftLookup(c);
    const position = new Map<string, string>();
    function walk(rows: Fields[], parent: string) {
      for (const e of rows) {
        requireValue(byKey.has(e.id) && !position.has(e.id), 'Menüposition ' + e.id);
        position.set(e.id, parent);
        walk(e.children ?? [], e.id);
      }
    }
    walk(site[0].navigation, 'home');
    const menuShape = (list: Fields[]): unknown => list.map((x) => [x.id, menuShape(x.children ?? [])]);
    requireValue(
      same(menuShape(site[0].navigation), menuShape(site[1].navigation)),
      'Sprachmenüs abgleichen'
    );
    const selection = [];
    for (const [rank, x] of catalogue.entries()) {
      const d = byKey.get(x.id)!;
      requireValue(!d.draft.pageSpec && d.version === 1, d.source_key + ' · neuerer Entwurf');
      const p = pages.find((y) => y.id === x.id);
      const model = models.find((y) => y.id === x.id);
      requireValue(p || model, x.id + ' · Quelldaten fehlen');
      const shared = p?.title ?? model!.name,
        title = typeof shared === 'string' ? { de: shared, en: shared } : shared,
        description = (p ?? model)!.description;
      const parent = (l: string) => x.slugs[l].split('/').slice(0, -1).join('/');
      const fromPath = catalogue.find((z) => locales.every((l) => z.slugs[l] === parent(l)));
      const key = position.get(x.id) ?? fromPath?.id;
      const home = x.id === 'home';
      requireValue(home || (key && byKey.has(key) && key === fromPath?.id), x.id + ' · Elternzuordnung');
      const standard = x.id === pilot;
      requireValue(
        !standard || (p && p.sections.every((s: Fields) => ['richText', 'image'].includes(s.type))),
        x.id + ' · Vorlage'
      );
      const fields: Fields = {
        pageSpec: 1,
        basis: x,
        template: standard ? 'standard' : model ? 'model' : 'existing',
        title,
        description,
        icon: p?.icon ?? pages.find((y) => y.id === key)?.icon,
        rank,
        position: {
          home,
          parentId: home ? undefined : byKey.get(key)!.id,
          slug: { de: x.slugs.de.split('/').at(-1), en: x.slugs.en.split('/').at(-1) }
        },
        project: position.get(x.id) === 'projects',
        anchors: standard ? [] : x.anchors,
        sections: standard ? p!.sections : [],
        searchable: x.id !== 'sections',
        indexable: true,
        sitemap: x.id !== 'sections'
      };
      for (const l of locales)
        requireValue(
          typeof title[l] === 'string' && typeof description[l] === 'string',
          x.id + ' · ' + l + ' · Stammdaten'
        );
      if (p) requireValue(same(x.slugs, p.slugs), x.id + ' · Pfade');
      const changed = await change(c, d, canonicalLinks(fields, d.id, index));
      selection.push({ id: d.id, version: changed.version });
    }
    await reindex(c);
    const previous = await state(c);
    const candidate = await prepare(c, selection);
    const diff = await c.query(
      `SELECT document_id,locale,path FROM release_routes WHERE release_id=$1 EXCEPT SELECT document_id,locale,path FROM release_routes WHERE release_id=$2`,
      [previous.release_id, candidate]
    );
    requireValue(!diff.rowCount, 'Ungeplanter Adresswechsel');
    await c.query("INSERT INTO page_imports VALUES('pages',$1,$2)", [signature, candidate]);
    console.log(
      pages.length,
      'pages',
      models.length,
      'models',
      position.size,
      'menu targets',
      claimed.length,
      'claims'
    );
    if (mode === '--plan') throw new Error('dry run');
    if (inject === '--interrupt' && process.env.STUDIO_INSTANCE !== 'local')
      throw new Error('interrupted');
    await activate(c, candidate);
    console.log('Activated', candidate);
  });
}
try {
  await main();
} catch (e) {
  if (!(e instanceof Error && e.message === 'dry run')) throw e;
  console.log('Vorschau zurückgerollt');
} finally {
  await db.end();
}
