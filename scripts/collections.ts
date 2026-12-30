import { resolve, join, basename } from 'node:path';
import { realpath, stat } from 'node:fs/promises';
import { isDeepStrictEqual as same } from 'node:util';
import { db, verifyTarget } from '../src/lib/server/db.ts';
import { type Fields, trans, ContentError } from '../src/lib/content.ts';
import { digest, requireValue, type Item } from '../src/lib/server/records.ts';
import { prepare, activate, reindex, state } from '../src/lib/server/publication.ts';
import { checkDomain, register } from '../src/lib/server/domain-store.ts';
import { keys, row, type Family } from '../src/lib/domain.ts';
import { storage, guardedFiles, readText, safePath } from '../src/lib/server/domain-files.ts';
import { bindKit } from '../src/lib/server/kit.ts';
const [mode, website, token] = process.argv.slice(2);
const scope = 'brick-design/1';
async function run() {
  requireValue(
    ['--plan', '--prepare', '--apply'].includes(mode) && website,
    'collections --plan|--prepare|--apply WEBSITE [Planhash oder Release]'
  );
  const root = await realpath(website),
    files = join(root, 'static');
  requireValue(
    basename(root) === 'bergjohann-com-studio-test' &&
      root.toLowerCase() === resolve(website).toLowerCase(),
    'Eigenständige Testkopie wählen'
  );
  return guardedFiles(async (c, journal) => {
    const plan = mode === '--plan';
    if (plan) await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    else {
      await c.query('SELECT pg_advisory_xact_lock(40404)');
      await c.query('SELECT id FROM content_items ORDER BY id FOR UPDATE');
    }
    await verifyTarget(c);
    const active = await state(c);
    const old = (await c.query('SELECT * FROM domain_imports WHERE scope=$1', [scope])).rows[0];
    const items: Item[] = (await c.query('SELECT * FROM content_items ORDER BY id')).rows;
    const live = new Map(
      (
        await c.query(
          'SELECT m.document_id,version FROM release_members m JOIN core_revisions r ON r.id=m.revision_id WHERE m.release_id=$1',
          [active.release_id]
        )
      ).rows.map((x) => [x.document_id, x.version])
    );
    const source: Fields = {};
    async function read(name: string, client = false) {
      const f = 'src/lib/' + (client ? '' : 'server/data/') + 'bricks/' + name + '.json';
      const raw = await readText(await safePath(root, f));
      source[f] = digest(raw);
      return JSON.parse(raw);
    }
    const models: Fields[] = await read('models'),
      sets = await read('collections'),
      refs = await read('references'),
      scene = await read('preview'),
      docs = await read('documents', true),
      credits: string[] = await read('brick-authors', true);
    const byKey = new Map(
      items
        .filter((x) => x.kind === 'catalog' && x.draft.template === 'model')
        .map((d) => [d.source_key, d])
    );
    const issues: string[] = [],
      summary: Fields[] = [],
      entries: Item[] = [];
    if (models.length !== byKey.size || new Set(models.map((m) => m.id)).size !== models.length)
      issues.push('Fehlende oder doppelte Modellzuordnung');
    for (const m of models) {
      const d = byKey.get(m.id);
      requireValue(d, m.id + ' · Katalogziel fehlt');
      if (
        !old &&
        (live.get(d.id) !== d.version ||
          d.draft.domain ||
          !same(m.name, d.draft.title) ||
          !same(m.description, d.draft.description))
      )
        issues.push(m.id + ' · abweichender Entwurf oder Zuordnung');
    }
    if (old)
      for (const d of old.witness.items) {
        const actual = items.find((a) => a.id === d.id);
        if (
          !actual ||
          actual.version !== d.version ||
          actual.source_key !== d.code ||
          actual.draft.domain !== d.family
        )
          issues.push(d.code + ' · Version oder Zuordnung geändert');
      }
    const writing = !plan && !old && mode === '--prepare' && !issues.length;
    const store = storage(c, writing, journal);
    const ids = new Map<string, string>();
    const add = async (family: Family, code: string, obj: Fields, base?: Item) => {
      const key = family + ':' + code;
      requireValue(!ids.has(key), key + ' · doppelt');
      const d = { domain: family, domainSpec: 1, ...obj };
      let id = base?.id ?? '00000000-0000-7000-8000-000000000001';
      if (writing) {
        const x = await register(c, family, code, d, base);
        checkDomain(x);
        entries.push(x);
        id = x.id;
      }
      ids.set(key, id);
    };
    const lookup = (family: string, code: string) => {
      const id = ids.get(family + ':' + code);
      requireValue(id, family + ' · fehlende Zuordnung ' + code);
      return id;
    };
    const image = async (x: Fields) => {
      const small = x.src.replace(/\.webp$/, '-' + (x.width === 1962 ? 1200 : 800) + '.webp');
      const variant =
        small !== x.src &&
        (await stat(join(files, small)).then(
          () => true,
          () => false
        ));
      return {
        ...x,
        src: await store.photo(files, x.src),
        ...(variant ? { small: await store.photo(files, small) } : {}),
        ...(x.thumbnail ? { thumbnail: await store.photo(files, x.thumbnail) } : {})
      };
    };
    await add('credits', 'ldraw', {
      title: trans('Bauteilquellen', 'Part credits'),
      names: keys(credits.map((name) => ({ name })))
    });
    for (const name of new Set(models.map((m) => m.designer)))
      await add('designer', name, { title: trans(name, name) });
    for (const name of new Set(models.map((m) => m.series).filter(Boolean)))
      await add('series', name, { title: trans(name, name) });
    for (const [code, x] of Object.entries(refs) as [string, Fields][])
      await add('reference', code, {
        code,
        title: x.title,
        alt: x.title,
        url: x.href,
        src: await store.photo(files, x.src)
      });
    const select = (a: string[]) => a.map((x) => row(lookup('reference', x)));
    for (const [code, x] of Object.entries(sets) as [string, Fields][]) {
      const use = models.flatMap((m) => m.collections).find((u) => u.id === code);
      await add('collection', code, { ...x, refs: select(use?.refs ?? []) });
    }
    for (const m of models) {
      try {
        const docKey = Object.keys(docs).find((k) => docs[k].href === m.downloads.pdf);
        requireValue(
          docKey && Object.values(docs).filter((d: any) => d.href === m.downloads.pdf).length === 1,
          'PDF-Zuordnung'
        );
        const kit = await bindKit(store, files, {
          ...m,
          source: m.id,
          docKey,
          document: docs[docKey],
          scene: scene[m.id],
          creditsId: lookup('credits', 'ldraw')
        });
        requireValue(kit.parts === m.bricks && kit.steps === m.steps, 'Zähler abweichend');
        await add('kit', m.id, { ...kit, title: m.name });
        summary.push({
          id: m.id,
          steps: kit.steps,
          parts: kit.parts,
          positions: kit.positions,
          pages: kit.pageCount,
          previews: kit.pages.length
        });
      } catch (e) {
        throw new ContentError(m.id + ' · ' + (e as Error).message);
      }
    }
    if (writing && process.env.STUDIO_INSTANCE === 'rehearsal' && process.env.TEST_INTERRUPT === 'files')
      throw Error('Unterbrechungsprobe');
    for (const m of models) {
      const target = byKey.get(m.id)!,
        ed = m.editorial,
        articles = [],
        media = [];
      for (const a of ed.articles) articles.push({ ...a, image: await image(a.image) });
      for (const a of m.media) media.push(await image(a));
      const parts = ed.paragraphs;
      requireValue(parts?.de.length === parts?.en.length, m.id + ' · Absätze');
      const story = {
        ...ed,
        articles: keys(articles),
        paragraphs: keys(
          (parts?.de ?? []).map((s: string, i: number) => ({ text: trans(s, parts.en[i]) }))
        ),
        included: { image: await image(ed.included.image), items: keys(ed.included.items) },
        ...(ed.panorama ? { panorama: await image(ed.panorama) } : {})
      };
      const collections = m.collections.map((u: Fields) => ({
        ...row(lookup('collection', u.id)),
        refs: select(u.refs)
      }));
      await add(
        'model',
        m.id,
        {
          ...target.draft,
          story,
          media: keys(media),
          collections,
          related: m.related.map((k: string) => {
            const x = byKey.get(k);
            requireValue(x && x !== target, 'Empfehlung ' + k);
            return row(x.id);
          }),
          age: m.age,
          designerId: lookup('designer', m.designer),
          ...(m.series ? { seriesId: lookup('series', m.series) } : {}),
          kitId: lookup('kit', m.id),
          poster: await store.photo(files, m.base.fallbackImage),
          downloads: { pdf: true, csv: true, xml: true }
        },
        target
      );
    }
    const hash = digest([source, store.manifest]);
    if (old && old.source_hash !== hash) issues.push('Abweichender Quellstand');
    const witness = {
      generation: active.generation,
      versions: [...byKey.values()].map((d) => [d.id, d.version]),
      hash
    };
    const planHash = digest(witness);
    const status = issues.length ? 'conflict' : old ? 'identical' : 'new';
    console.log(
      JSON.stringify({
        status,
        issues,
        models: summary,
        files: store.count(),
        entries: ids.size,
        planHash,
        active,
        prepared: old?.release_id
      })
    );
    if (plan) return;
    requireValue(!issues.length, issues.join(' · '));
    if (old) {
      if (mode === '--prepare' || active.release_id === old.release_id) return;
      requireValue(token === old.release_id, 'Geprüfte Freigabe angeben');
      await activate(c, old.release_id);
      console.log('Aktiv', old.release_id);
      return;
    }
    requireValue(writing && token === planHash, 'Zuerst aktuellen Plan prüfen und vorbereiten');
    await c.query(
      "INSERT INTO approved_kits SELECT id,version,draft FROM content_items WHERE draft->>'domain'='kit'"
    );
    await reindex(c);
    const release = await prepare(
      c,
      entries.map(({ id, version }) => ({ id, version }))
    );
    await c.query('INSERT INTO domain_imports VALUES($1,$2,$3,$4)', [
      scope,
      hash,
      release,
      {
        ...witness,
        items: entries.map((x) => ({
          code: x.source_key,
          id: x.id,
          family: x.draft.domain,
          version: x.version
        }))
      }
    ]);
    console.log('Kandidat', release);
  });
}
try {
  await run();
} catch (e) {
  console.error((e as Error).message);
  if (process.env.STUDIO_INSTANCE === 'rehearsal')
    console.error((e as Error).stack?.split('\n').slice(1, 5));
  process.exitCode = 1;
} finally {
  await db.end();
}
