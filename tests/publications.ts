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
page.setDefaultTimeout(50000);
page.on('pageerror', (err) => console.log('client', err.message));
const button = (name: string) => page.getByRole('button', { name, exact: true });
const read = async (key: string) =>
  (await db.query('select * from content_items where source_key=$1', [key])).rows[0];
const strip = (x: Fields) => JSON.parse(JSON.stringify(x, (k, v) => (k === '_key' ? undefined : v)));
const initial = await transaction(state);
const content = async (id: string, l: string) => {
  const o = (
    await db.query(
      'select payload from release_outputs join activations using(release_id) join active_release using(generation) where document_id=$1 and locale=$2',
      [id, l]
    )
  ).rows[0].payload;
  const r = await fetch(site + '/api/pages/' + o.slug + '?lang=' + l);
  assert.ok(r.ok, 'website ' + r.status);
  return r.json();
};

const edit = async (key: string, fn: (d: Fields) => void) => {
  const x = await read(key);
  fn(x.draft);
  return transaction(async (c) => {
    const next = await change(c, x, x.draft);
    await reindex(c, next);
    return next;
  });
};
const publish = async (...docs: Fields[]) =>
  transaction(async (c) => {
    const id = await prepare(
      c,
      docs.map((x) => ({ id: x.id, version: x.version }))
    );
    await activate(c, id);
    return id;
  });
const back = async (id = initial.release_id) =>
  transaction(async (c) => rollback(c, id, (await state(c)).generation));
import { randomUUID } from 'node:crypto';
import { commandFor, detail, receive } from '../src/lib/server/library.ts';
const origin = process.env.ORIGIN!;
const data = (name: string, bytes: Buffer, id?: string, version = 1) => {
  const d = new FormData();
  d.set('retry', randomUUID());
  d.set('file', new File([new Uint8Array(bytes)], name));
  if (id) {
    d.set('id', id);
    d.set('version', String(version));
  }
  return d;
};
function pdf(n: number) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count ' +
      n +
      ' /Kids [' +
      Array.from({ length: n }, (_, i) => i * 2 + 3 + ' 0 R').join(' ') +
      '] >>'
  ];
  for (let i = 0; i < n; i++) {
    const stream =
      (i === 0 ? '0.08 0.22 0.33' : i === 1 ? '0.10 0.56 0.57' : '0.83 0.43 0.27') +
      ' rg 0 0 500 700 re f 0.92 0.95 0.85 rg 40 410 410 12 re f 40 370 280 10 re f 40 50 ' +
      (i + 1) * 90 +
      ' 275 re f\n';
    objects.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 700] /Resources << >> /Contents ' +
        (i * 2 + 4) +
        ' 0 R >>',
      '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream'
    );
  }
  let raw = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f '];
  for (const [i, s] of objects.entries()) {
    offsets.push(String(raw.length).padStart(10, '0') + ' 00000 n ');
    raw += i + 1 + ' 0 obj\n' + s + '\nendobj\n';
  }
  const last = raw.length;
  return Buffer.from(
    raw +
      'xref\n0 ' +
      offsets.length +
      '\n' +
      offsets.join('\n') +
      '\ntrailer\n<< /Size ' +
      offsets.length +
      ' /Root 1 0 R >>\nstartxref\n' +
      last +
      '\n%%EOF\n'
  );
}
const status = async (id: string, code = 404, mime?: string, headers = {}) => {
  const r = await fetch(origin + '/media/' + id, { headers });
  assert.equal(r.status, code);
  if (mime) {
    assert.equal(r.headers.get('content-type'), mime);
    assert.match(r.headers.get('cache-control')!, /no-store/);
  }
  return r;
};

const events = (d: Fields): Fields[] =>
  d.sections.find((x: Fields) => x.type === 'timeline').categories.flatMap((x: Fields) => x.events);
try {
  const pub = await read('publications'),
    career = await read('career');
  const entry = pub.draft.sections.find((x: Fields) => x.id.includes('-ix-'));
  const old = entry.id,
    newId = 'issue-' + pub.version;
  const match = (d: Fields) =>
    events(d).find((x) =>
      [old, newId].includes(x.action?.href?.split?.('#').pop() ?? x.action?.href?.anchor)
    )!;
  const before = await content(career.id, 'de'),
    original = await content(pub.id, 'de');
  const documents = original.sections.flatMap((x: Fields) =>
    x.media?.document ? [x.media.document] : []
  );
  assert.deepEqual(
    [
      documents.length,
      documents.flatMap((x: Fields) => x.pages).length,
      events(before).length,
      events(before).filter((x) => x.media?.document).length
    ],
    [10, 38, 48, 15]
  );
  const timeline = career.draft.sections.find((s: Fields) => s.type === 'timeline');
  const cat = timeline.categories.findIndex((x: Fields) => x.events.includes(match(career.draft)));
  await page.goto('/seiten?id=' + career.id + '&section=' + timeline.id);
  const root = page.locator('#section-' + timeline.id);
  await root.locator('.rail').first().locator('.entry-row').nth(cat).click();
  const event = match(career.draft);
  await root.getByLabel('Ereignis filtern').fill(event.id);
  await root.locator('.rail').nth(1).locator('.entry-row').first().click();
  await e(root.getByText(/Automatische Vorschau/)).toBeVisible();
  await root.getByLabel('Ereignis filtern').scrollIntoViewIfNeeded();
  await shot('03-Zeitachse');
  const newer = await edit('career', (d) => {
    match(d).title.de = 'Draft only';
    match(d).image = { ...d.sections[0].image, alt: { de: 'Foto', en: 'Photo' }, decorative: false };
  });
  await page.goto('/seiten?id=' + pub.id + '&section=' + old);
  await button('Dokumentseite nach unten').click();
  page.once('dialog', (d) => d.accept(newId));
  await button('Anker ändern').click();
  await button('Speichern').click();
  await e(page.locator('.desk [role=status]')).toHaveText('Entwurf gespeichert');
  const saved = await read('publications');
  assert.equal(
    saved.draft.sections.find((x: Fields) => x.id === newId).media.document.pages[0].src,
    entry.media.document.pages[1].src
  );
  await button('Zur Freigabe prüfen').click();
  await button('Prüfen').click();
  const auto = page
    .locator('dialog details')
    .filter({ has: page.locator('summary').filter({ hasText: 'Neu berechnete Ausgaben' }) })
    .first();
  await e(auto.locator('details')).toHaveCount(2);
  await auto.locator('details summary').first().click();
  await auto.locator('details p').first().scrollIntoViewIfNeeded();
  await shot('06-Vergleich');
  await button('Jetzt aktivieren').click();
  await e(page.locator('dialog[open]')).toHaveCount(0);
  for (const l of ['de', 'en']) {
    const doc = await content(pub.id, l),
      journey = await content(career.id, l);
    const pages = doc.sections.find((x: Fields) => x.id === newId).media.document.pages;
    assert.deepEqual(match(journey).media.document.pages, pages);
    assert.notEqual(match(journey).title, 'Draft only');
    assert.equal(match(journey).action.href.split('#').pop(), newId);
    if (l === 'de') {
      await page.goto(site + '/' + l + '/' + doc.slug + '#' + old, { waitUntil: 'domcontentloaded' });
      await e(page.locator('#' + old)).toHaveCount(1);
      const issue = page.locator('#' + newId);
      await issue.scrollIntoViewIfNeeded();
      await e(issue.locator('img')).toHaveCount(pages.length);
      await e
        .poll(() =>
          issue
            .locator('img')
            .evaluateAll((nodes) => nodes.every((x) => (x as HTMLImageElement).naturalWidth > 0))
        )
        .toBe(true);
      await page.evaluate(() =>
        window.document.querySelector(location.hash)?.parentElement?.scrollIntoView({ block: 'center' })
      );
      await shot('04-Dokument');
    }
  }
  console.log(
    '38 pages, 48 events, 15 inherited actions, dependency preview, alias and draft isolation verified'
  );
  await publish(newer);
  const own = match(await content(career.id, 'de'));
  assert.ok(own.image && !own.media);
  const pdfPrivate = await receive(data('source.pdf', pdf(2))),
    offered = await receive(data('offer.pdf', pdf(1)));
  const document = (d: Fields) => d.sections.find((x: Fields) => x.id === newId).media.document;
  await publish(
    await edit('publications', (d) =>
      Object.assign(document(d), {
        sourcePdf: '/private/' + pdfPrivate.file,
        downloadFile: '/private/' + offered.file,
        download: true
      })
    )
  );
  await status(pdfPrivate.file);
  await status(offered.file, 200);
  await publish(
    await edit('publications', (d) => {
      delete document(d).download;
      delete document(d).downloadFile;
    })
  );
  const info = await transaction((c) => detail(c, offered.id));
  await commandFor({
    id: offered.id,
    action: 'block',
    version: info.version,
    generation: info.generation,
    file: offered.file
  });
  await status(offered.file);
  await status(pdfPrivate.file);
  assert.equal((await fetch(document(await content(pub.id, 'de')).pages[0].src)).status, 200);
  await back();
  assert.deepEqual(await content(career.id, 'de'), before);
  assert.deepEqual(await content(pub.id, 'de'), original);
  console.log('override, private source, revoked download, retained previews and rollback verified');
} catch (error) {
  await shot('Probe-Fehler');
  console.log((await page.locator('[role=alert]').allTextContents()).join(' ').slice(0, 250));
  throw error;
} finally {
  await close();
  await browser.close();
  await db.end();
}
