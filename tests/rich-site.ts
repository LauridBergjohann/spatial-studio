import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { owner } from './browser-owner.ts';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, prepare, activate, rollback } from '../src/lib/server/publication.ts';
import type { Fields } from '../src/lib/content.ts';
import { change } from '../src/lib/server/records.ts';
import { reindex } from '../src/lib/server/publication.ts';
import { mkdir } from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 120000
});
const { page, close } = await owner(browser);
const shots = process.env.TEST_SHOTS;
async function shot(name: string) {
  if (!shots) return;
  assert.ok(isAbsolute(shots));
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: join(shots, name + '.png') });
}
const e = expect.configure({ timeout: 40000 });
page.setDefaultTimeout(20000);
page.on('pageerror', (err) => console.log('client', err.message));
const button = (name: string) => page.getByRole('button', { name, exact: true });
const read = async (key: string) =>
  (await db.query('select * from content_items where source_key=$1', [key])).rows[0];

import { localize } from '../src/lib/content.ts';
const current = () => read('home'),
  before = await current();
const intro = (d: Fields, l: 'de' | 'en') =>
  localize(d.draft.sections.find((x: Fields) => x.id === 'welcome').introductionContent, l).blocks;
const de = intro(before, 'de'),
  en = intro(before, 'en');
const runs = de[0].text,
  links = runs.filter((x: Fields) => x.type === 'link');
const target = links[1],
  sentence = runs.map((r: Fields) => r.text).join('');
const initial = await transaction(state);
const section = page.locator('#section-welcome');
const edit = section.getByRole('textbox', { name: 'Einführung', exact: true });
const save = button('Speichern');
async function open() {
  await page.goto('/seiten?id=' + before.id + '&section=welcome');
  const t = section.locator('summary').filter({ hasText: 'Dachzeile und Einführung' });
  if (!(await edit.isVisible())) await t.click();
  await e(edit).toBeVisible();
}
async function range(start: number, end = start) {
  await edit.evaluate(
    (el, [a, b]) => {
      const p = el.querySelector('p')!;
      const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      let left: Node | undefined, right: Node | undefined;
      while (w.nextNode()) {
        const n = w.currentNode,
          len = n.textContent!.length;
        if (!left) {
          if (a <= len) left = n;
          else a -= len;
        }
        if (b <= len) {
          right = n;
          break;
        } else b -= len;
      }
      if (!left || !right) throw Error('Range');
      (el as HTMLElement).focus();
      getSelection()!.setBaseAndExtent(left, a, right, b);
    },
    [start, end]
  );
  await page.waitForTimeout(100);
}
try {
  await open();
  assert.equal(links.length, 5);
  await e(edit.locator('p')).toHaveCount(1);
  await e(edit.locator('a')).toHaveCount(5);
  assert.equal(await edit.textContent(), sentence);
  await e(save).toBeDisabled();
  const from = sentence.indexOf(target.text);
  await range(from - 1, from + target.text.length + 1);
  await edit.press('Control+k');
  await e(section.getByText(/nur einen Link/)).toBeVisible();
  await range(from, from + target.text.length);
  await edit.press('Control+k');
  const modal = page.locator('dialog[open]');
  await e(modal.getByLabel('Linktext')).toHaveValue(target.text);
  await modal.getByLabel('Query-Parameter').fill('tag=first&tag=second');
  await modal.getByText('Link übernehmen').click();
  await e(save).toBeEnabled();
  await section.getByRole('button', { name: 'Link lösen' }).first().click();
  await e(edit.locator('a')).toHaveCount(4);
  await edit.press('Control+z');
  await e(edit.locator('a')).toHaveCount(5);
  await range(from, from + target.text.length);
  await edit.press('Control+k');
  await e(modal.getByLabel('Query-Parameter')).toHaveValue('tag=first&tag=second');
  await modal.getByLabel('Query-Parameter').fill('tag=ux&tag=ui');
  await modal.getByText('Link übernehmen').click();
  await range(from, from + target.text.length);
  await edit.press('Control+k');
  await modal.getByText('Abbrechen').click();
  await e(edit).toBeFocused();
  assert.equal(await page.evaluate(() => getSelection()?.toString()), target.text);
  const point = sentence.indexOf('.', sentence.indexOf(links[2].text)) + 1;
  assert.ok(point > 0);
  await range(point);
  await edit.press('Enter');
  await e(edit.locator('p')).toHaveCount(2);
  await edit.press('Backspace');
  await e(edit.locator('p')).toHaveCount(1);
  await edit.press('Enter');
  await e(edit.locator('p')).toHaveCount(2);
  await edit.press('Control+End');
  await edit.press('Shift+Enter');
  await page.keyboard.insertText('Test');
  await e(edit.locator('br:not(.ProseMirror-trailingBreak)')).toHaveCount(1);
  await save.click();
  await e(page.locator('.desk [role=status]').first()).toHaveText('Entwurf gespeichert');
  const after = await current(),
    result = intro(after, 'de');
  assert.deepEqual(intro(after, 'en'), en);
  assert.equal(result.length, 2);
  assert.equal(result[0].text.map((r: Fields) => r.text).join(''), sentence.slice(0, point));
  await page.reload();
  await open();
  await e(edit.locator('p')).toHaveCount(2);
  await e(edit.locator('a')).toHaveCount(5);
  console.log('Selection, links, history, paragraphs, soft break, DE/EN, reload');
  await transaction(async (c) =>
    activate(c, await prepare(c, [{ id: after.id, version: after.version }]))
  );
  const web = await page.context().newPage();
  for (const lang of ['de', 'en']) {
    await web.goto(site + '/' + lang, { waitUntil: 'domcontentloaded' });
    const ps = web.locator('#welcome .ps-prose p');
    await e(ps).toHaveCount(lang === 'de' ? 2 : 1);
    await e(ps.locator('a')).toHaveCount(5);
    await e(ps.locator('br')).toHaveCount(lang === 'de' ? 1 : 0);
    if (lang === 'de')
      assert.deepEqual(
        new URL((await ps.locator('a').nth(1).getAttribute('href'))!, site).searchParams.getAll('tag'),
        ['ux', 'ui']
      );
  }
  await transaction(async (c) => rollback(c, initial.release_id, (await state(c)).generation));
  console.log('Website paragraphs, anchors, query order and break');
  await edit.press('Control+End');
  await edit.evaluate((el) => {
    const data = new DataTransfer();
    data.setData(
      'text/html',
      '<div style="font-size:80px"><script>bad()</script><a href="javascript:bad()">X</a><b>Y</b></div>'
    );
    el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
    );
  });
  await e(edit.locator('strong')).toHaveText('Y');
  await e(edit.locator('a')).toHaveCount(5);
  assert.ok(!(await edit.textContent())?.includes('bad()'));
  await edit.press('Control+End');
  await edit.press('Enter');
  await section.getByRole('button', { name: 'Aufzählung', exact: true }).first().click();
  await page.keyboard.insertText('One');
  await edit.press('Enter');
  await page.keyboard.insertText('Two');
  await edit.press('Enter');
  await edit.press('Enter');
  await page.keyboard.insertText('End');
  await e(edit.locator('p[data-item]')).toHaveText(['One', 'Two']);
  await e(edit.locator('p').last()).toHaveText('End');
  assert.equal(await edit.locator('p').last().getAttribute('data-item'), null);
  console.log('Paste and list exit');
} catch (err) {
  await shot('Fehler-Text');
  throw err;
} finally {
  await close();
  await browser.close();
  await db.end();
}
