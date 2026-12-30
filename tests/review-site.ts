import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, prepare, activate, rollback } from '../src/lib/server/publication.ts';
import { edit, outline } from '../src/lib/server/structure.ts';
import { trans, type Fields } from '../src/lib/content.ts';
import { owner } from './browser-owner.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const initial = await transaction(state);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 120000
});
const { page, close } = await owner(browser);
const e = expect.configure({ timeout: 30000 });
page.setDefaultTimeout(60000);
try {
  const delayed = Promise.withResolvers<void>();
  await page.route('**/structure', async (r) => {
    if (r.request().method() !== 'POST') return r.continue();
    const response = await r.fetch();
    await delayed.promise;
    await r.fulfill({ response });
  });
  await page.goto('/website?group=ui');
  const input = page.locator('textarea').first(),
    save = page.getByText('Speichern', { exact: true });
  await input.fill('Erstes');
  const sent = page.waitForRequest((r) => r.method() === 'POST');
  await save.click();
  await sent;
  try {
    await input.fill('Zweites');
  } finally {
    delayed.resolve();
  }
  await e(save).toBeEnabled();
  await e(input).toHaveValue('Zweites');
  await save.click();
  await e(page.getByRole('status')).toContainText('Entwurf gespeichert');
  await page.reload();
  await e(input).toHaveValue('Zweites');
  const list = (await transaction((c) => outline(c, new URLSearchParams()))) as Fields;
  const x = list.rows.find((r: Fields) => r.source_key === 'brick-design');
  assert.ok(x.anchors.includes('brick-builds') && x.anchors.includes('page-heading'));
  const detail = (await transaction((c) => outline(c, new URLSearchParams({ id: x.id })))) as Fields;
  const url = 'https://bergjohann.com/de/' + x.path.de + '?sort=x&sort=y#brick-builds';
  const body = '[Beispiel](' + url + ') ' + url + ' <' + url + '> `' + url + '` https://example.test/ok';
  detail.draft.sections.push({
    id: 'auto-links',
    type: 'richText',
    title: trans('Links', 'Links'),
    format: 'markdown',
    body: trans(body, body)
  });
  const saved = (await transaction((c) =>
    edit(c, { action: 'save', id: x.id, version: x.version, draft: detail.draft })
  )) as { id: string; version: number };
  const id = await transaction((c) => prepare(c, [saved]));
  await transaction((c) => activate(c, id));
  try {
    for (const l of ['en', 'de']) {
      await page.goto(site + '/' + l + '/' + x.path[l], { waitUntil: 'domcontentloaded' });
      for (const key of ['page-heading', 'brick-builds', 'auto-links'])
        await e(page.locator('#' + key)).toHaveCount(1);
      const links = page.locator('#auto-links a[href*="sort="]');
      await e(links).toHaveCount(3);
      for (const a of await links.all())
        assert.equal(
          (await a.getAttribute('href'))?.replace('/?', '?'),
          '/' + l + '/' + x.path[l] + '?sort=x&sort=y#brick-builds'
        );
      await e(page.locator('#auto-links code')).toHaveText(url);
      await e(page.locator('#auto-links a[href="https://example.test/ok"]')).toHaveCount(1);
    }
  } finally {
    await transaction(async (c) => rollback(c, initial.release_id, (await state(c)).generation));
  }
  console.log('Delayed real save, language paths, anchors, Markdown DOM and rollback verified');
} finally {
  await close();
  await browser.close();
  await db.end();
}
