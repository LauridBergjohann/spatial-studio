import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { owner } from './browser-owner.ts';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, rollback } from '../src/lib/server/publication.ts';
import { trans, locales, type Fields } from '../src/lib/content.ts';
import { href } from '../src/lib/routes.ts';
const origin = process.env.ORIGIN!,
  site = process.env.WEBSITE_ORIGIN!;
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
assert.match(site, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(!site.endsWith(':5183'));
const initial = await transaction(state);
const browser = await chromium.launch();
const auth = { Authorization: 'Bearer ' + process.env.DELIVERY_KEY };
async function http(path: string, status = 200, headers: Record<string, string> = {}, method = 'GET') {
  const r = await fetch(path, { headers, method, redirect: 'manual' });
  assert.equal(r.status, status, path);
  return r;
}
try {
  const user = await owner(browser),
    other = await owner(browser);
  try {
    const api = origin + '/api/v1/site?locale=de';
    await http(api, 401);
    await http(api, 405, auth, 'POST');
    await http(api + '&locale=en', 400, auth);
    assert.equal(await (await http(api, 200, auth, 'HEAD')).text(), '');
    const directory = await (await http(api + '&view=discovery', 200, auth)).json();
    assert.ok(directory.pages.length >= 26);
    assert.equal(directory.navigation.length, 5);
    assert.equal(directory.footer.length, 4);
    assert.ok(directory.pages.every((p: Fields) => !p.sections && !p.basis && !p.position));
    const post = async (q: Fields, status = 200) => {
      const r = await user.context.request.post('/structure', {
        headers: { origin },
        data: q,
        timeout: 60000
      });
      const result = await r.json();
      assert.equal(r.status(), status, q.action + ' ' + (result.message ?? ''));
      return result;
    };
    const tree = async () => (await user.context.request.get('/structure')).json();
    const rows = (await tree()).rows as Fields[];
    const parent = rows.find((x) => x.template === 'standard' && x.kind === 'catalog')!;
    const created = await post({ action: 'create', parent: parent.id });
    const draft = (await (await user.context.request.get('/structure?id=' + created.id)).json()).draft;
    const suffix = created.id.slice(-8);
    draft.title = trans('Datenprobe ' + suffix, 'Testing ' + suffix);
    draft.description = trans('Beispiel', 'Example');
    draft.sections = [
      {
        type: 'richText',
        id: 'start',
        title: draft.title,
        blocks: [{ type: 'paragraph', text: draft.description }]
      }
    ];
    const row = await post({ action: 'save', ...created, draft });
    const candidate = () => post({ action: 'prepare', selection: [row] });
    const path = (await tree()).rows.find((x: Fields) => x.id === row.id).path;
    const url = site + href('de', path.de);
    const proof = (id: string) => '/proof/' + id + '?lang=de&document=' + row.id;
    const a = await candidate();
    await http(url, 404);
    await http(origin + proof(a.release), 401);
    assert.equal((await other.context.request.get(proof(a.release))).status(), 404);
    await http(url, 404, { 'x-studio-proof': 'a'.repeat(43) });
    const view = await user.page.goto(proof(a.release), {
      waitUntil: 'domcontentloaded',
      timeout: 60000
    });
    assert.equal(view?.status(), 200, 'SSR proof');
    await expect(user.page.locator('body')).toContainText('Beispiel');
    assert.equal(await user.page.locator('script').count(), 0);
    assert.match(view!.headers()['cache-control'], /no-store/);
    await http(url, 404);
    await post({ action: 'revoke', release: a.release });
    assert.equal((await user.context.request.get(proof(a.release))).status(), 404);
    const expired = await candidate();
    await db.query(
      "UPDATE studio_preview SET expires_at=now()-interval '1 second' WHERE release_id=$1",
      [expired.release]
    );
    assert.equal((await user.context.request.get(proof(expired.release))).status(), 404);
    const ending = await owner(browser);
    const temporary = await ending.context.request.post('/structure', {
      headers: { origin },
      data: { action: 'prepare', selection: [row] }
    });
    assert.ok(temporary.ok());
    const sessionRelease = (await temporary.json()).release;
    const cookies = await ending.context.cookies();
    await ending.close();
    const loggedOut = await browser.newContext({ baseURL: origin });
    await loggedOut.addCookies(cookies);
    assert.equal((await loggedOut.request.get(proof(sessionRelease))).status(), 401);
    await loggedOut.close();
    const b = await candidate(),
      stale = await candidate();
    await post({ action: 'activate', release: b.release });
    await post({ action: 'activate', release: stale.release }, 409);
    const preview = await (await http(api + '&path=' + path.de, 200, auth)).json();
    assert.match(preview.content.sharePath, /^\/go\/[\w-]{10}$/);
    assert.ok(
      !JSON.stringify(preview).match(
        /"(draft|basis|owner_session|storage_key|source_hash|private|targetId|mediaId|archived_at)"\s*:/
      )
    );
    for (const l of locales) {
      const pathL = href(l, path[l]);
      const html = await (await http(site + pathL)).text();
      assert.ok(html.includes(draft.description[l]));
      assert.ok(html.includes('hreflang="en"') && html.includes('rel="canonical"'));
      const search = await (await http(site + '/api/search?lang=' + l + '&q=' + suffix)).json();
      assert.equal(search.pages.filter((x: Fields) => x.href === pathL).length, 1);
      assert.equal((await (await http(site + '/sitemap.xml')).text()).split(pathL + '</loc>').length, 2);
      assert.ok(!(await (await http(site + '/' + l + '/blog/feed.xml')).text()).includes(suffix));
    }
    await user.page.goto(url, { timeout: 60000 });
    await expect(user.page.getByText('Beispiel', { exact: true })).toBeVisible();
    console.log(
      'PASS delivery GET HEAD permissions, private SSR, second session, expiry, revocation, stale generation, SEO, search, sitemap, RSS'
    );
  } finally {
    await user.close();
    await other.close();
  }
} finally {
  const active = await transaction(state);
  if (active.release_id !== initial.release_id)
    await transaction((c) => rollback(c, initial.release_id, active.generation));
  await browser.close();
  await db.end();
}
