import assert from 'node:assert/strict';
import { db, transaction } from '../src/lib/server/db.ts';
import { identity, change } from '../src/lib/server/records.ts';
import { prepare, activate, rollback, state } from '../src/lib/server/publication.ts';
import { trans, locales } from '../src/lib/content.ts';
import { href } from '../src/lib/routes.ts';
import { chromium } from '@playwright/test';

const e = process.env,
  web = e.WEBSITE_ORIGIN!;
assert.equal(e.STUDIO_INSTANCE, 'rehearsal');
assert.match(web, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.notEqual(new URL(web).port, '5183');
const page = async (l: string, path: string) => {
  const r = await fetch(web + '/api/pages/' + path + '?lang=' + l);
  assert.equal(r.status, 200, path);
  return r.json();
};
const browser = await chromium.launch();
try {
  const tab = await browser.newPage();
  const live = await transaction(state);
  const old = (await db.query('SELECT release_id FROM activations WHERE generation=1')).rows[0]
    .release_id;
  const d = (
    await db.query("SELECT * FROM content_items WHERE kind='catalog' AND draft->>'template'='standard'")
  ).rows[0];
  const slug = d.draft.basis.slugs;
  const share =
    '/go/' +
    (await db.query("SELECT path FROM route_claims WHERE namespace='go' AND document_id=$1", [d.id]))
      .rows[0].path;
  const initial = [];
  for (const l of locales) {
    const p = await page(l, slug[l]);
    assert.equal(p.id, d.source_key);
    assert.equal(p.sharePath, share);
    initial.push(p);
    assert.equal(p.sections[0].id, d.draft.basis.anchors[0]);
    assert.equal(p.sections[0].layout, d.draft.sections[0].layout);
    assert.equal(p.sections[0].spacing, d.draft.sections[0].spacing);
    assert.equal(p.breadcrumbs.at(-2).href, href(l, slug[l].split('/').slice(0, -1).join('/')));
    const view = await tab.goto(web + href(l, slug[l]));
    assert.equal(view?.status(), 200);
    await tab
      .locator('[id="' + p.sections[0].id + '"]')
      .first()
      .waitFor();
    const posts = await (
      await fetch(e.ORIGIN + '/api/v1/posts?locale=' + l, {
        headers: { authorization: 'Bearer ' + e.DELIVERY_KEY }
      })
    ).json();
    for (const post of posts.posts.filter((x: any) => x.teaserFrom))
      assert.ok((await page(l, post.slug)).article.teaser.src);
  }
  const { candidate, child } = await transaction(async (c) => {
    const updated = await change(c, d, { ...d.draft, title: trans('Pilotentwurf', 'Draft pilot') });
    const child = await identity(c, 'page', 'pilot-' + crypto.randomUUID(), {
      pageSpec: 1,
      template: 'standard',
      position: { slug: trans('probe', 'trial'), parentId: d.id },
      title: trans('Probe', 'Trial'),
      description: trans('Test', 'Test'),
      sections: [
        {
          type: 'richText',
          id: 'intro',
          title: trans('Probe', 'Trial'),
          blocks: [{ type: 'paragraph', text: trans('Fahrt', 'Journey') }]
        }
      ]
    });
    return {
      candidate: await prepare(
        c,
        [updated, child].map(({ id, version }) => ({ id, version }))
      ),
      child
    };
  });
  assert.deepEqual(await page('de', slug.de), initial[0]);
  await transaction((c) => activate(c, candidate));
  for (const l of locales) {
    const p = await page(l, slug[l] + '/' + child.draft.position.slug[l]);
    assert.equal(p.breadcrumbs.at(-2).href, href(l, slug[l]));
    assert.equal((await page(l, slug[l])).title, l === 'de' ? 'Pilotentwurf' : 'Draft pilot');
  }
  const back = (id: string) => transaction(async (c) => rollback(c, id, (await state(c)).generation));
  await back(old);
  for (const [i, l] of locales.entries()) {
    const p = await page(l, slug[l]);
    assert.deepEqual(p.sections, initial[i].sections);
    assert.equal(p.description, initial[i].description);
    assert.equal(p.icon, initial[i].icon);
    const r = await fetch(web + share, { redirect: 'manual', headers: { 'accept-language': l } });
    assert.equal(r.status, 307);
    assert.equal(r.headers.get('location'), href(l, slug[l]));
    assert.equal((await fetch(web + href(l, slug[l] + '/' + child.draft.position.slug[l]))).status, 404);
  }
  await back(candidate);
  assert.equal((await page('de', slug.de + '/probe')).title, 'Probe');
  await back(live.release_id);
  assert.deepEqual(await page('de', slug.de), initial[0]);
  console.log(
    'Pilot DE + EN, source fields, project teaser, private draft, same ID and share key, mixed ancestry, activation and both restore directions OK'
  );
} finally {
  await browser.close();
  await db.end();
}
