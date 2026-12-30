import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { db, transaction } from '../src/lib/server/db.ts';
import { identity, requireValue, digest, draftLookup } from '../src/lib/server/records.ts';
import { parseLink } from '../src/lib/routes.ts';
import { prepare, activate, reindex } from '../src/lib/server/publication.ts';
import type { Fields } from '../src/lib/content.ts';
const [mode, dir] = process.argv.slice(2);
const site = (l: string) => JSON.parse(readFileSync(join(dir, 'site-' + l + '.json'), 'utf8'));
const de = site('de'),
  en = site('en');
requireValue(['--plan', '--apply'].includes(mode), 'menus --plan|--apply <directory>');
try {
  await transaction(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(40404)');
    const job = (await c.query("SELECT * FROM page_imports WHERE name='menus'")).rows[0];
    const hash = digest([de, en]);
    if (job) {
      requireValue(job.source_hash === hash, 'Quelle geändert');
      console.log('Unverändert', job.release_id);
      return;
    }
    requireValue(
      !(await c.query("SELECT FROM content_items WHERE kind='menu' AND draft ? 'area'")).rowCount,
      'Menü bereits vorhanden'
    );
    const index = await draftLookup(c);
    const titles=new Map((await c.query("SELECT id,draft->'title' title FROM content_items WHERE draft ? 'pageSpec'")).rows.map(x=>[x.id,x.title]));
    function convert(a: Fields[], b: Fields[]): Fields[] {
      requireValue(a.length === b.length, 'Menüs abgleichen');
      return a.map((v, i) => {
        const w = b[i],
          href = parseLink(v.href, index, 'de', ''),
          other = parseLink(w.href, index, 'en', '');
        requireValue(
          w.id === v.id && digest(href) === digest(other) && w.icon === v.icon,
          'Menüziel ' + v.id
        );
        if (v.id && typeof href !== 'string')
          requireValue(index.keys.get(v.id) === href.targetId, 'Technische ID ' + v.id);
        const title=typeof href==='string'?undefined:titles.get(href.targetId);
        return {
          id: crypto.randomUUID(),
          label: { de: v.label===title?.de?'':v.label, en: w.label===title?.en?'':w.label },
          href,
          icon: v.icon,
          social: v.social,
          children: v.children ? convert(v.children, w.children) : undefined
        };
      });
    }
    const footer = (s: Fields) =>
      ['imprint', 'privacy', 'github', 'linkedin'].map((key, i) => ({
        id: i < 2 ? s.messages.links[key].split('/').pop() : key,
        href: s.messages.links[key],
        label: s.messages.footer[key === 'github' ? 'source' : key],
        social: i >= 2,
        icon: i >= 2 ? key : undefined
      }));
    const foot = (s: Fields) => footer(s).map((x) => ({ ...x, id: x.social ? x.id : undefined }));
    const menus = [
      { area: 'main', items: convert(de.navigation, en.navigation) },
      { area: 'footer', items: convert(foot(de), foot(en)) }
    ];
    const selection = [];
    for (const data of menus) {
      const x = await identity(c, 'menu', data.area, data, 1, 2, 'navigation');
      selection.push({ id: x.id, version: x.version });
      await reindex(c, x);
    }
    const id = await prepare(c, selection);
    await c.query("INSERT INTO page_imports VALUES('menus',$1,$2)", [hash, id]);
    if (mode === '--plan') throw Error('plan');
    console.log('Menüs', id, await activate(c, id));
  });
} catch (e) {
  if (!(e instanceof Error && e.message === 'plan')) throw e;
  console.log('Vorschau zurückgerollt');
} finally {
  await db.end();
}
