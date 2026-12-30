// Regression probes for 9f50156. Use only a new database via scripts/isolated.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID, randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
import { edit, outline } from '../src/lib/server/structure.ts';
import sharp from 'sharp';
import { db, reader, transaction, checkConfig, database, verifyTarget } from '../src/lib/server/db.ts';
import { activate, prepare } from '../src/lib/server/publication.ts';
import { identity, type Item } from '../src/lib/server/records.ts';
import { trans, privateUrl, type Fields } from '../src/lib/content.ts';
import { receive, commandFor, detail } from '../src/lib/server/library.ts';
import { provision } from '../scripts/provision.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'test');
assert.match(database, /^studio_test_[a-f0-9]{12}$/);
checkConfig();
const sql = async (q: string, values: unknown[] = []) => (await db.query(q, values)).rows;
const fresh = await db.connect();
try {
  await verifyTarget(fresh);
  assert.equal(
    (await fresh.query("SELECT to_regclass('documents') t")).rows[0].t,
    null,
    'The regression suite requires an empty disposable test database.'
  );
} finally {
  fresh.release();
}
type Ref = Pick<Item, 'id' | 'version'>;
const release = async (...docs: Ref[]) =>
  transaction(async (c) => {
    const r = await prepare(
      c,
      docs.map(({ id, version }) => ({ id, version }))
    );
    await activate(c, r);
    return r;
  });
const draft = async (x: Ref): Promise<Fields> =>
  (await sql('SELECT draft FROM content_items WHERE id=$1', [x.id]))[0].draft;
const save = async (x: Ref, body: Fields) =>
  transaction((c) =>
    edit(c, { action: 'save', id: x.id, version: x.version, draft: body, recalculate: false })
  ) as Promise<Ref>;
const active = async (x: Ref) =>
  (
    await sql(
      'SELECT o.locale,o.payload FROM release_outputs o JOIN activations a USING(release_id) JOIN active_release p USING(generation) WHERE o.document_id=$1 ORDER BY o.locale',
      [x.id]
    )
  ).map((row) => row.payload);
const text = () => [
  {
    id: 'intro',
    type: 'richText',
    title: trans('Titel', 'Title'),
    blocks: [{ type: 'paragraph', text: trans('Fahre zur See', 'Go sailing') }]
  }
];
const upload = async (background: string) => {
  const buf = await sharp({ create: { width: 96, height: 72, channels: 3, background } })
    .png()
    .toBuffer();
  const form = new FormData();
  form.set('retry', randomUUID());
  form.set('file', new File([new Uint8Array(buf)], 'probe.png'));
  return receive(form);
};
const origin = process.env.ORIGIN!;
let server: ReturnType<typeof spawn> | undefined;
try {
  execFileSync(process.execPath, ['scripts/migrate.ts']);
  const home = await transaction((c) =>
    identity(c, 'catalog', 'home', {
      pageSpec: 1,
      basis: { id: 'home', slugs: trans(), aliases: [], anchors: [] },
      template: 'existing',
      title: trans('Start', 'Home'),
      description: trans('Beginn', 'Start'),
      position: { home: true, slug: trans() },
      sections: []
    })
  );
  await release(home);
  server = spawn(process.execPath, ['scripts/serve.ts'], { stdio: 'inherit' });
  for (let i = 0; i < 200; i++) {
    if ((await fetch(origin + '/login').catch(() => undefined))?.ok) break;
    await delay(200);
  }
  const headers = { Authorization: 'Bearer ' + process.env.DELIVERY_KEY };
  const api = origin + '/api/v1/site?locale=de';

  const page = (key: string, slug = key, parent = home.id, sections: Fields[] = text()) =>
    transaction((c) =>
      identity(c, 'page', key, {
        pageSpec: 1,
        template: 'standard',
        position: { parentId: parent, slug: trans(slug, slug) },
        searchable: true,
        indexable: true,
        sitemap: true,
        title: trans('Seite ' + key, 'Page ' + key),
        description: trans('Beispiel', 'Sample'),
        sections
      })
    );
  await test('Control · site API distinguishes unpublished, released and draft data', async () => {
    const x = await page('control');
    const path = api + '&path=control';
    assert.equal((await fetch(path)).status, 401);
    assert.equal((await fetch(path, { headers })).status, 404);
    await release(x);
    const d = await draft(x);
    d.title.de = 'Private revision';
    await save(x, d);
    const live = await fetch(path, { headers });
    assert.equal(live.status, 200);
    const data = await live.json();
    assert.equal(data.content.title.de ?? data.content.title, 'Seite control');
    assert.equal(data.content.sections.length, 1);
    assert.equal((await fetch(path, { headers, method: 'HEAD' })).status, 200);
    const summary = await (await fetch(api, { headers })).json();
    assert.ok(!summary.pages.some((r: Fields) => r.sections));
    assert.ok(!JSON.stringify(summary).includes('Private revision'));
  });
  await test('T1 · ignored Rich Text metadata must not release an unused private image', async () => {
    const x = await upload('#467');
    const status = async () => {
      const response = await fetch(origin + '/media/' + x.file, { redirect: 'manual' });
      if (response.status === 200)
        assert.ok(
          response.headers.get('content-type')?.startsWith('image/png') &&
            (await response.arrayBuffer()).byteLength > 0
        );
      return response.status;
    };
    assert.equal(await status(), 404);
    const sample = await page('report');
    const d = await draft(sample);
    d.sections[0].unusedPicture = { src: privateUrl(x.file), alt: trans('Privat', 'Private') };
    const saved = await save(sample, d);
    const r = await release(saved);
    const payloads = await active(saved);
    assert.equal(payloads.length, 2);
    assert.ok(!JSON.stringify(payloads).includes(x.file));
    const files = await sql('SELECT locale FROM release_files WHERE release_id=$1 AND file_id=$2', [
      r,
      x.file
    ]);
    const http = await status();
    assert.deepEqual({ http, uses: files.length }, { http: 404, uses: 0 });
    d.sections.push({
      id: 'shown',
      type: 'image',
      title: trans('Bild', 'Picture'),
      image: { src: privateUrl(x.file), alt: trans('Blau', 'Blue') }
    });
    const good = await release(await save(saved, d));
    assert.deepEqual(
      (
        await sql('SELECT pointer FROM release_files WHERE release_id=$1 AND file_id=$2', [good, x.file])
      ).map((x) => x.pointer),
      Array(2).fill('/sections/1/image/src')
    );
    assert.equal(await status(), 200);
    d.sections.pop();
    await release(await save({ ...saved, version: saved.version + 1 }, d));
    assert.equal(await status(), 200);
  });
  await test('T2 · moving only a child with keep addresses uses its live routes', async () => {
    const parent = await page('boats'),
      child = await page('sailing', 'sailing', parent.id);
    await release(parent, child);
    const paths = async () => (await active(child)).map((x) => x.slug);
    const before = await paths();
    assert.deepEqual(before, ['boats/sailing', 'boats/sailing']);
    const proposal = await draft(parent);
    proposal.position.slug = trans('neu-entwurf', 'draft-only');
    await save(parent, proposal);
    const move = await draft(child);
    move.position.parentId = home.id;
    await release(await save(child, move));
    assert.deepEqual(
      (await active(parent)).map((x) => x.slug),
      ['boats', 'boats']
    );
    assert.deepEqual(await paths(), before);
    const another = await page('another', 'another', parent.id);
    await release(another);
    proposal.position.slug = trans();
    await save({ ...parent, version: parent.version + 1 }, proposal);
    const second = await draft(another);
    second.position.parentId = home.id;
    await release(await save(another, second));
    assert.deepEqual(
      (await active(another)).map((x) => x.slug),
      ['boats/another', 'boats/another']
    );
  });
  await test('T3 · a DE selection must not replace text when adding a link in EN', async () => {
    const source = await page('selection');
    const email = 'review@example.invalid',
      password = randomBytes(32).toString('hex');
    await provision(email, password);
    const browser = await chromium.launch();
    try {
      const tab = await browser.newPage({ viewport: { width: 1480, height: 940 } });
      tab.setDefaultTimeout(9000);
      await tab.goto(origin + '/login');
      await tab.getByLabel('E-Mail-Adresse').fill(email);
      await tab.getByLabel('Passwort').fill(password);
      await tab.getByRole('button', { name: 'Anmelden' }).click();
      await tab.waitForURL(origin + '/');
      await tab.goto(origin + '/seiten?id=' + source.id + '&lang=de');
      const field = tab.getByLabel('Absatz 1', { exact: true });
      await expect(field).toHaveValue('Fahre zur See');
      await field.focus();
      await field.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 6));
      await tab.getByText('EN', { exact: true }).click();
      await expect(field).toHaveValue('Go sailing');
      await tab.getByText('+ Link', { exact: true }).first().click();
      const modal = tab.locator('dialog[open]');
      await modal.locator('.hits button').first().click();
      await modal.getByLabel('Beschriftung').selectOption({ label: 'Eigener Text' });
      await modal.getByLabel('Linktext').fill('Name');
      await modal.getByText('Link übernehmen', { exact: true }).click();
      await tab.getByRole('button', { name: 'Speichern', exact: true }).click();
      await expect(tab.getByRole('button', { name: 'Speichern', exact: true })).toBeDisabled();
      await expect
        .poll(
          async () =>
            (await sql('select version from content_items where id=$1', [source.id]))[0].version
        )
        .toBe(2);
      const saved = (await draft(source)).sections[0].blocks[0].text;
      assert.equal(saved.de, 'Fahre zur See');
      assert.ok(
        Array.isArray(saved.en) && saved.en.some((e: Fields) => e.type === 'link' && e.text === 'Name')
      );
      assert.equal(
        saved.en
          .filter((e: Fields) => e.type !== 'link')
          .map((e: Fields) => e.text)
          .join(''),
        'Go sailing'
      );
      await page('other-a', 'clash');
      await page('other-b', 'clash');
      await tab.goto(origin + '/seiten?id=' + source.id + '&lang=en');
      await tab.reload();
      const en = tab.locator('textarea').filter({ visible: true });
      await expect
        .poll(() =>
          en.evaluateAll((els: HTMLTextAreaElement[]) => els.some((x) => x.value === 'Go sailing'))
        )
        .toBe(true);
      await tab.getByLabel('Absatz 1 · 1', { exact: true }).evaluate((el: HTMLTextAreaElement) => {
        el.focus();
        el.setSelectionRange(0, 4);
      });
      await tab.getByText('DE', { exact: true }).click();
      await expect(field).toHaveValue('Fahre zur See');
      const start = tab.getByText('+ Link', { exact: true }).first();
      await start.click();
      await modal.getByText('Abbrechen').click();
      await start.click();
      await modal.getByLabel('Adresse einfügen').fill('/de/clash/?b=1&a=2&b=3#intro');
      await modal.getByText('Erkennen', { exact: true }).click();
      await expect(modal.locator('.hits button')).toHaveCount(2);
      await expect(modal.getByText('Link übernehmen', { exact: true })).toBeDisabled();
      await modal.locator('.hits button').first().click();
      await expect(modal.getByLabel('Query-Parameter')).toHaveValue('b=1&a=2&b=3');
      await modal.getByText('Link übernehmen', { exact: true }).click();
      await tab.getByRole('button', { name: 'Speichern', exact: true }).click();
      await expect
        .poll(async () => (await draft(source)).sections[0].blocks[0].text.de[0]?.text)
        .toBe('Fahre zur See');
      const de = (await draft(source)).sections[0].blocks[0].text.de[1];
      assert.deepEqual(de.href.query, [
        ['b', '1'],
        ['a', '2'],
        ['b', '3']
      ]);
      assert.equal(de.href.anchor, 'intro');
    } finally {
      await browser.close();
    }
  });
  await test('T4 · anchor rename with an alias preserves inherited image alt text', async () => {
    const image = await upload('#753');
    const defaults = async (de: string, en: string) => {
      const i = await transaction((c) => detail(c, image.id));
      await commandFor({
        id: image.id,
        version: i.version,
        action: 'save',
        meta: { ...i.meta, alt: trans(de, en) }
      });
    };
    await defaults('Vorher', 'Original');
    const entry = await page('gallery', 'gallery', home.id, [
      {
        id: 'first',
        type: 'image',
        title: trans('Bild', 'Picture'),
        image: { src: privateUrl(image.file), alt: trans() }
      }
    ]);
    await release(entry);
    const alts = async () => (await active(entry)).map((p) => p.sections[0].image.alt);
    const before = await alts();
    assert.deepEqual(before, ['Vorher', 'Original']);
    await defaults('Nachher', 'Modified');
    const next = await draft(entry);
    next.sections[0].aliases = ['first'];
    next.sections[0].id = 'second';
    const renamed = await save(entry, next);
    await release(renamed);
    assert.deepEqual(await alts(), before);
    const more = await draft(entry);
    const fresh = structuredClone(more.sections[0]);
    fresh.id = 'third';
    delete fresh.aliases;
    delete fresh._key;
    more.sections.unshift(fresh);
    const moved = await save(renamed, more);
    await release(moved);
    assert.deepEqual(
      (await active(entry)).map((p) => p.sections[1].image.alt),
      before
    );
    await defaults('Aktuell', 'Latest');
    const chosen = await draft(entry);
    chosen.sections[1].image.altRefresh = randomUUID();
    await release(await save(moved, chosen));
    assert.deepEqual(
      (await active(entry)).map((p) => p.sections.map((s: Fields) => s.image.alt)),
      [
        ['Nachher', 'Aktuell'],
        ['Modified', 'Latest']
      ]
    );
  });
  await test('T5 · ambiguous internal URLs with a trailing slash return the same two target IDs', async () => {
    const a = await page('same-a', 'same'),
      b = await page('same-b', 'same');
    const matches = async (url: string) => {
      const res = (await transaction((c) =>
        outline(c, new URLSearchParams({ url, lang: 'de' }))
      )) as Fields;
      return (res.candidates ?? []).sort();
    };
    const expected = [a.id, b.id].sort();
    assert.deepEqual(await matches('/de/same'), expected);
    assert.deepEqual(await matches('https://bergjohann.com/de/same?a=1&a=2#intro'), expected);
    assert.deepEqual(await matches('https://bergjohann.com/de/same/?a=1&a=2#intro'), expected);
  });
} finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
  await Promise.all([db.end(), reader.end()]);
}
