import assert from 'node:assert/strict';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, prepare, activate, reindex, rollback } from '../src/lib/server/publication.ts';
import { change } from '../src/lib/server/records.ts';
import { selectedSite } from '../src/lib/server/site-selection.ts';
import { siteSelection, versionPattern } from '../src/lib/site-query.ts';
import type { Fields } from '../src/lib/content.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const origin = process.env.ORIGIN!,
  site = process.env.WEBSITE_ORIGIN!;
assert.match(origin, /^http:\/\/127\.0\.0\.1:(?!5181)\d+$/);
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const initial = await transaction(state);
const req = async (q: string, status = 200, locale = 'de', method = 'GET') => {
  const r = await fetch(origin + '/api/v1/site?locale=' + locale + q, {
    headers: { authorization: 'Bearer ' + process.env.DELIVERY_KEY },
    method
  });
  assert.equal(r.status, status, q);
  assert.match(r.headers.get('cache-control') ?? '', /no-store/);
  if (method === 'HEAD') {
    assert.equal(await r.text(), '');
    return;
  }
  return r.json();
};
const brand = (await db.query("SELECT * FROM content_items WHERE source_key='website-brand'")).rows[0];
const currentName = async () => {
  const r = await fetch(site + '/api/site?lang=de');
  assert.equal(r.status, 200);
  return (await r.json()).messages.brand.name;
};
const undo = () =>
  transaction(async (c) => {
    const now = await state(c);
    if (now.release_id !== initial.release_id) await rollback(c, initial.release_id, now.generation);
    const x = (await c.query('SELECT * FROM content_items WHERE id=$1', [brand.id])).rows[0];
    if (JSON.stringify(x.draft) !== JSON.stringify(brand.draft))
      await reindex(c, await change(c, x, brand.draft));
  });
try {
  const path = '&path=';
  const full = await req(path);
  const first = await req(path + '&include=content,globals,navigation,footer');
  assert.match(first.shellVersion, versionPattern);
  const conditional = '&include=content&shellVersion=' + first.shellVersion;
  for (const field of ['content', 'globals', 'navigation', 'footer'])
    assert.deepEqual(first[field], full[field]);
  assert(!('posts' in first));
  const overview = await req('&include=pages,globals,navigation,footer');
  assert.equal(overview.shellVersion, first.shellVersion);
  const next = await req(path + conditional);
  assert.deepEqual(Object.keys(next).sort(), [
    'content',
    'generation',
    'modelVersion',
    'shellVersion',
    'version'
  ]);
  assert.deepEqual(next.content, full.content);
  assert.equal(next.shellVersion, first.shellVersion);
  assert.deepEqual(await req(path + '&include=content'), {
    version: full.version,
    generation: full.generation,
    modelVersion: full.modelVersion,
    content: full.content
  });
  const section = full.content.sections[0];
  const single = await req(path + '&section=' + section.id);
  assert.deepEqual(single.content.sections, [section]);
  assert(!('globals' in single || 'posts' in single || 'spatial' in single.content));
  const nested = { id: 'inner', type: 'heading' };
  const fake = {
    content: { sections: [{ type: 'grid', id: 'grid', blocks: [{ sections: [nested] }] }] }
  };
  assert.deepEqual(
    selectedSite(fake, 'de', siteSelection(new URLSearchParams('path=&section=inner'))!, false)?.content
      .sections,
    [nested]
  );
  assert.notEqual((await req(path + conditional, 200, 'en')).shellVersion, first.shellVersion);
  assert.deepEqual((await req('&include=navigation')).navigation, full.navigation);
  const index = await req('');
  const models = await req('&include=models');
  assert.deepEqual(
    models.models,
    index.pages.filter((p: Fields) => p.template === 'model')
  );
  assert(models.models.length > 0 && !('pages' in models));
  const model = '&model=' + models.models[0].id;
  assert.deepEqual((await req(model + conditional)).content, (await req(model)).content);
  const discovery = await req('&view=discovery&include=pages,posts,globals');
  assert.deepEqual(discovery.pages, (await req('&view=discovery')).pages);
  assert(!('shellVersion' in discovery));
  await req(path + conditional, 200, 'de', 'HEAD');
  for (const q of [
    '&include=',
    '&include=content',
    '&include=globals,globals',
    '&include=__proto__',
    '&include=version',
    '&include=posts,',
    '&include=footer&include=posts',
    '&shellVersion=bad',
    '&section=inner',
    '&path=&include=models',
    '&path=&include=globals&section=inner',
    '&path=&section=a&section=b',
    '&view=discovery&shellVersion=' + first.shellVersion
  ])
    await req(q, 400);
  await req('&path=missing-' + brand.id + '&include=navigation', 404);
  await req(path + '&section=missing-' + brand.id, 404);
  console.log(
    'Legacy parity, includes, sections, model list and detail, discovery, languages, HEAD, invalid requests'
  );
  const before = await currentName();
  assert.equal(before, first.globals['brand.name']);
  const edited = structuredClone(brand.draft);
  edited.values['brand.name'].de = 'Delivery probe';
  const record = await transaction(async (c) => {
    const row = await change(c, brand, edited);
    await reindex(c, row);
    return row;
  });
  assert.deepEqual(await req(path + conditional), next);
  await transaction(async (c) =>
    activate(c, await prepare(c, [{ id: brand.id, version: record.version }]))
  );
  const changed = await req(path + conditional);
  assert.notEqual(changed.shellVersion, first.shellVersion);
  assert.equal(changed.globals['brand.name'], edited.values['brand.name'].de);
  assert.deepEqual(changed.navigation, full.navigation);
  assert.deepEqual(changed.footer, full.footer);
  assert.equal(await currentName(), edited.values['brand.name'].de);
  const updated = path + '&include=content&shellVersion=' + changed.shellVersion;
  assert(!('globals' in (await req(updated))));
  await undo();
  const back = await req(updated);
  assert.equal(back.shellVersion, first.shellVersion);
  assert.deepEqual(back.globals, full.globals);
  assert.equal(await currentName(), before);
  console.log('Isolated draft, same-response shell refresh, test website and rollback');
} finally {
  await undo();
  await db.end();
}
