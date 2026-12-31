// Local, offline ingestion. No code from the website is evaluated.
import { readFileSync, realpathSync } from 'node:fs';
import { join, basename, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual as same } from 'node:util';
import { groups } from '../src/lib/website.ts';
import { verify } from '../src/lib/server/website.ts';
import { identity } from '../src/lib/server/records.ts';
import sharp from 'sharp';
import { db, transaction } from '../src/lib/server/db.ts';
import {
  requireValue,
  change,
  digest,
  canonicalLinks,
  draftLookup,
  type Item,
  type Client
} from '../src/lib/server/records.ts';
import { prepare, activate, reindex, state } from '../src/lib/server/publication.ts';
import { ingest } from '../src/lib/server/library.ts';
import { prepareFile } from '../src/lib/server/formats.ts';
import { prepareImage, bytes } from '../src/lib/server/media.ts';
import { locales, localize, privateUrl, type Fields } from '../src/lib/content.ts';
import { sectionKeys } from '../src/lib/section-keys.ts';
import { output } from '../src/lib/catalogue.ts';
import { href, parseLink } from '../src/lib/routes.ts';

const [mode, website, ...names] = process.argv.slice(2);
const sha = (v: Buffer) => createHash('sha256').update(v).digest('hex');
const root = realpathSync(website);
requireValue(
  basename(root) === 'bergjohann-com-studio-test' && root === resolve('../bergjohann-com-studio-test'),
  'Unabhängige Website-Kopie angeben'
);
const read = (key: string) => {
  const p = join(root, key);
  requireValue(p.startsWith(root + sep) && p === realpathSync(p), 'Quellpfad prüfen');
  return readFileSync(p);
};
const json = (k: string) => JSON.parse(read('src/lib/server/data/' + k + '.json').toString());
function sources(doc: Fields) {
  const paths = new Map<string, Set<string>>();
  for (const l of locales) {
    const visit = (v: any): any => {
      if (Array.isArray(v)) return v.map(visit);
      if (!v || typeof v !== 'object') return v;
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => [k, k === 'href' ? '#link' : visit(x)])
      );
    };
    const local = visit(localize(doc.sections, l));
    const planned = output(local, 'section[]', '/sections', (role, v, p) => {
      if (
        ['photo', 'paper', 'dark', 'poster', 'movie', 'captions'].includes(role) &&
        typeof v === 'string' &&
        v.startsWith('/')
      ) {
        requireValue(/^\/[a-zA-Z0-9._/-]+$/.test(v) && !v.includes('..'), 'Lokale Medienadresse prüfen');
        if (!paths.has(v)) paths.set(v, new Set());
        paths.get(v)!.add(l + ' ' + role + ' ' + p);
      }
      return v;
    });
    requireValue(same(planned, local), doc.id + ' · Unzugeordnete Felder');
  }
  return paths;
}
const fileData = new Map<string, Buffer>(),
  hashes = new Map<string, string>();
const address = (v: string) => {
  if (!fileData.has(v)) {
    const data = read('static' + v);
    fileData.set(v, data);
    hashes.set(v, sha(data));
  }
  return hashes.get(v)!;
};
function applyMedia(obj: any, map: Map<string, string>, field = '') {
  if (!obj || typeof obj !== 'object') return;
  if (obj.src && obj.alt === '') obj.decorative = true;
  for (const [k, v] of Object.entries(obj)) {
    const name = ['de', 'en'].includes(k) ? field : k;
    if (typeof v === 'string' && ['src', 'srcDark', 'poster'].includes(name) && map.has(v))
      obj[k] = privateUrl(map.get(v)!);
    else applyMedia(v, map, name);
  }
}
async function media(c: Client, path: string, links: Map<string, string>) {
  const hash = address(path),
    raw = fileData.get(path)!;
  const known = (
    await c.query(
      'select a.* from source_assets s join assets a on a.id=s.file_id where s.path=$1 and s.digest=$2',
      [path, hash]
    )
  ).rows[0];
  if (known) {
    await bytes(known);
    return known.id as string;
  }
  const svg = path.endsWith('.svg');
  if (svg)
    requireValue(
      !/<!ENTITY|<script|<foreignObject|(?:href|src)\s*=\s*['"](?!#)|url\(\s*[^#]|@import|\son[a-z]+\s*=/i.test(
        raw.toString()
      ),
      'Nur eigenständige SVG-Grafiken ohne aktive Inhalte'
    );
  const data = svg
    ? await sharp(raw, {
        limitInputPixels: 32_000_000,
        density: path.startsWith('/branding/') ? 216 : 72
      })
        .png()
        .toBuffer()
    : raw;
  const film = /\.(?:mp4|webm|vtt)$/i.test(path)
    ? await prepareFile(new File([new Uint8Array(data)], basename(path)))
    : undefined;
  const photo = film?.image ?? (await prepareImage(data, basename(path) + (svg ? '.png' : '')));
  const inherited = links.get(path);
  const prior =
    inherited &&
    (
      await c.query('SELECT * FROM file_access WHERE id=$1 AND allowed AND name=$2', [
        inherited,
        photo.asset.name
      ])
    ).rows[0];
  let id: string;
  if (prior && [photo.digest, hash].includes(prior.digest)) {
    await bytes(prior);
    id = prior.id;
  } else {
    // Stable v4-shaped storage retry token derived from the exact source identity, never from bytes alone.
    const h = digest(['website', path, hash]);
    const retry = [
      h.slice(0, 8),
      h.slice(8, 12),
      '4' + h.slice(13, 16),
      'b' + h.slice(17, 20),
      h.slice(20, 32)
    ].join('-');
    // Retain original public raster bytes unless normalization of orientation is required.
    if (!film) {
      const info = await sharp(data).metadata();
      if (!info.orientation || info.orientation === 1) {
        photo.data = Buffer.from(data);
        photo.digest = sha(data);
      }
    }
    id = (await ingest(c, photo, retry, undefined, { spec: film?.spec ?? { size: photo.data.length } }))
      .file;
  }
  await c.query('INSERT INTO source_assets(path,digest,file_id) VALUES ($1,$2,$3)', [path, hash, id]);
  return id;
}
async function blogLinks(c: Client) {
  const found = new Map<string, string>();
  const rows = (
    await c.query(
      "SELECT DISTINCT ON (d.id) d.source_key,r.snapshot FROM content_items d JOIN core_revisions r ON r.document_id=d.id WHERE d.kind='post' ORDER BY d.id,r.version"
    )
  ).rows;
  for (const row of rows) {
    if (!/^blog-[a-z0-9-]+$/.test(row.source_key)) continue;
    let raw;
    try {
      raw = json('blog/' + row.source_key);
    } catch {
      continue;
    }
    function walk(a: Fields, b: Fields) {
      if (!a || !b || typeof a !== 'object') return;
      for (const [k, v] of Object.entries(a)) {
        if (
          ['src', 'poster', 'srcDark'].includes(k) &&
          typeof v === 'string' &&
          typeof b[k] === 'string' &&
          b[k].startsWith('/private/')
        )
          found.set(v, b[k].slice(9));
        else walk(v, b[k]);
      }
    }
    walk(raw, row.snapshot);
  }
  return found;
}
async function importGlobals(c: Client, plan: boolean) {
  const seed = JSON.parse(readFileSync(realpathSync(names[1]), 'utf8'));
  const files: Record<string, string> = {
    logoLight: '/branding/logo-light.svg',
    logoDark: '/branding/logo-dark.svg',
    icon: '/branding/favicon-48.png',
    apple: '/branding/apple-touch-icon.png'
  };
  const hashes = Object.values(files).map(address);
  requireValue(same(Object.keys(seed).sort(), Object.keys(groups).sort()), 'Website-Gruppen fehlen');
  const selection = [];
  for (const global of Object.keys(groups)) {
    const d: Fields = { global, values: {}, rules: {}, images: {} };
    for (const [k, v] of Object.entries(seed[global]) as [string, Fields][]) {
      d.rules[k] = {
        label: v.label,
        context: v.context,
        params: [...new Set([...v.en.matchAll(/\{([a-zA-Z]+)\}/g)].map((m) => m[1]))]
      };
      d.values[k] = { de: v.de, en: v.en };
    }
    if (global === 'seo') d.images.share = {};
    const key = 'website-' + global;
    const signature = digest([1, d, global === 'brand' ? hashes : []]);
    const prev = (
      await c.query(
        'SELECT d.version,s.version AS imported,s.signature FROM content_items d LEFT JOIN section_imports s ON d.id=s.document_id WHERE d.source_key=$1',
        [key]
      )
    ).rows[0];
    const status = prev
      ? prev.version === prev.imported && prev.signature === signature
        ? 'unchanged'
        : 'conflict'
      : 'new';
    console.log(JSON.stringify({ key, signature, status, texts: Object.keys(d.rules).length }));
    if (prev) {
      requireValue(plan || status === 'unchanged', key + ' · Neuere Arbeit oder geänderte Quelle');
      continue;
    }
    if (global === 'brand')
      for (const [id, path] of Object.entries(files))
        d.images[id] = { src: privateUrl(plan ? crypto.randomUUID() : await media(c, path, new Map())) };
    verify(d);
    if (plan) continue;
    const doc = await identity(c, 'menu', key, d, 1, 2, 'website');
    await reindex(c, doc);
    selection.push({ id: doc.id, version: doc.version, signature });
  }
  if (plan || !selection.length) return;
  const candidate = await prepare(
    c,
    selection.map(({ id, version }) => ({ id, version }))
  );
  for (const { id, version, signature } of selection) {
    const rows = await c.query(
      'SELECT locale,payload FROM release_outputs WHERE release_id=$1 AND document_id=$2',
      [candidate, id]
    );
    requireValue(rows.rowCount === 2, 'Sprachausgabe fehlt');
    for (const { locale, payload } of rows.rows)
      for (const [k, x] of Object.entries(seed[payload.global]) as [string, Fields][])
        requireValue(payload.values[k] === x[locale], k + ' · Ausgabe weicht ab');
    await c.query('INSERT INTO section_imports VALUES($1,$2,$3,$4)', [
      id,
      signature,
      version,
      candidate
    ]);
  }
  if (mode === '--apply') await activate(c, candidate);
  console.log({ candidate, groups: selection.length });
}
async function run(c: Client) {
  const plan = mode === '--plan';
  requireValue(
    plan || ['--apply', '--prepare', '--interrupt'].includes(mode),
    'sections --plan|--prepare|--apply <copy> <keys...>'
  );
  if (plan) await c.query('SET TRANSACTION READ ONLY');
  else await c.query('SELECT pg_advisory_xact_lock(40404)');
  if (mode === '--interrupt')
    requireValue(process.env.STUDIO_INSTANCE === 'rehearsal', 'Nur in der Probe');
  if (names[0] === 'website') return importGlobals(c, plan);
  const before = await state(c);
  const all: string[] = json('pages/index');
  const keys = names[0] === 'all' ? all : names;
  requireValue(
    keys.length &&
      new Set(keys).size === keys.length &&
      keys.every((k) => all.includes(k) && /^[a-z0-9-]+$/.test(k)),
    'Quellen auswählen'
  );
  const rows: Item[] = (
    await c.query(
      "SELECT * FROM content_items WHERE kind='catalog'" + (plan ? '' : ' ORDER BY id FOR UPDATE')
    )
  ).rows;
  const jobs: Fields[] = (await c.query('select * from section_imports')).rows;
  const current = (
    await c.query('select document_id, revision_id from release_members where release_id=$1', [
      before.release_id
    ])
  ).rows;
  const work = keys.map((key) => {
    const doc = json('pages/' + key + '.page'),
      item = rows.find((x) => x.source_key === key)!;
    requireValue(
      doc.id === key && item?.draft.pageSpec === 1 && same(doc.slugs, item.draft.basis.slugs),
      key + ' · Identität oder Pfade geändert'
    );
    const files = sources(doc),
      media = [...files].map(([path, roles]) => ({ path, hash: address(path), roles: [...roles] }));
    const hash = digest([1, doc, media]),
      old = jobs.find((j) => j.document_id === item.id);
    const status = old
      ? old.signature !== hash || old.version !== item.version
        ? 'conflict'
        : 'unchanged'
      : item.draft.template === 'standard'
        ? 'managed'
        : item.draft.template === 'existing' && item.version === 2
          ? 'new'
          : 'conflict';
    console.log(
      JSON.stringify({
        key,
        id: item.id,
        version: item.version,
        hash,
        status,
        old: old?.signature,
        revision: current.find((x) => x.document_id === item.id)?.revision_id,
        ...(plan || status === 'conflict' ? { comparison: { current: item.draft, source: doc } } : {}),
        source: doc.sections.map((s: Fields) => [s.type, s.id]),
        media,
        slugs: doc.slugs
      })
    );
    return { item, doc, hash, status, files };
  });
  if (plan) return;
  const conflicts = work.filter((x) => x.status === 'conflict');
  requireValue(
    !conflicts.length,
    'Neuere Arbeit erhalten · Konflikt ' + conflicts.map((x) => x.doc.id).join(', ')
  );
  const todo = work.filter((x) => x.status === 'new');
  if (!todo.length) {
    console.log('Keine Änderungen');
    return;
  }
  const index = await draftLookup(c);
  const aliases = await blogLinks(c);
  const links = new Map<string, string>();
  for (const x of todo)
    for (const path of x.files.keys())
      if (!links.has(path)) {
        links.set(path, await media(c, path, aliases));
        if (mode === '--interrupt') throw Error('interrupt: media');
      }
  const selection = [];
  for (const x of todo) {
    const d = structuredClone(x.item.draft);
    d.template = 'standard';
    d.sections = structuredClone(x.doc.sections);
    d.anchors = [];
    d.sectionSpec = 1;
    for (const k of ['bodyLayout', 'bodySpacing', 'pageTitle', 'breadcrumbs'])
      if (Object.hasOwn(x.doc, k)) d[k] = x.doc[k];
    applyMedia(d.sections, links);
    sectionKeys(d.sections);
    const next = await change(c, x.item, canonicalLinks(d, x.item.id, index));
    selection.push({ id: next.id, version: next.version });
    await reindex(c, next);
  }
  const candidate = await prepare(c, selection);
  const rowsOut = (
    await c.query('SELECT document_id,locale,payload FROM release_outputs WHERE release_id=$1', [
      candidate
    ])
  ).rows;
  const reverse = new Map([...links].map(([name, id]) => [id, name]));
  const url = (s: string) => s.replace(/\/(?=[?#])/, '');
  for (const [i, x] of todo.entries()) {
    for (const l of locales) {
      const out = rowsOut.find((o) => o.document_id === x.item.id && o.locale === l).payload;
      const expected = { ...localize(x.doc, l), slugs: x.doc.slugs };
      function compare(a: any, b: any, p: string) {
        if (same(a, b)) return;
        if (p.endsWith('/href')) {
          const link = parseLink(a, index, l, x.item.id);
          const want =
            typeof link === 'string'
              ? link
              : href(l, index.paths.get(link.targetId)![l], link.query, link.anchor);
          requireValue(url(want) === url(b), p + ' · URL');
          return;
        }
        if (typeof a === 'string' && typeof b === 'string' && reverse.get(b.split('/').at(-1)!) === a)
          return;
        if (a && b && typeof a === 'object' && typeof b === 'object') {
          for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
            if (k === 'media' && !a.media && !a.image && a.action?.href?.pageId) {
              const target = rowsOut
                .find((o) => o.locale === l && o.payload.id === a.action.href.pageId)
                ?.payload.sections?.find((s: Fields) => s.id === a.action.href.sectionId);
              requireValue(
                target?.media?.kind === 'document' &&
                  same(b.media?.document?.pages, target.media.document.pages) &&
                  b.media.document.href === b.action.href,
                p + ' · Vorschau'
              );
              continue;
            }
            if (['width', 'height'].includes(k) && b.src && reverse.has(b.src.split('/').at(-1))) {
              if (a[k] !== b[k]) console.log('Dateimaß', p, k, a[k], b[k]);
              continue;
            }
            compare(a[k], b[k], p + '/' + k);
          }
          return;
        }
        throw Error(p + ' · nicht erklärte Differenz');
      }
      for (const field of [
        'title',
        'description',
        'slugs',
        'sections',
        'pageTitle',
        'bodySpacing',
        'bodyLayout'
      ])
        compare(expected[field], out[field], x.doc.id + '/' + l + '/' + field);
    }
    await c.query(
      'INSERT INTO section_imports(document_id,signature,version,release_id) VALUES ($1,$2,$3,$4)',
      [x.item.id, x.hash, selection[i].version, candidate]
    );
  }
  if (mode === '--apply') await activate(c, candidate);
  console.log(
    JSON.stringify({
      before: before.release_id,
      candidate,
      activated: mode === '--apply',
      documents: todo.length,
      sources: links.size
    })
  );
}
try {
  await transaction(run);
} finally {
  await db.end();
}
