// Additional regressions for 682a60f. Use scripts/isolated.ts on a disposable instance.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID, randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
import sharp from 'sharp';
import { db, reader, transaction, checkConfig, database, verifyTarget } from '../src/lib/server/db.ts';
import { setPicture } from '../src/lib/picture.ts';
import { activate, prepare, reindex, rollback, state } from '../src/lib/server/publication.ts';
import { identity, change, type Item } from '../src/lib/server/records.ts';
import { trans, privateUrl, localize, type Fields } from '../src/lib/content.ts';
import { receive, commandFor, detail, browse } from '../src/lib/server/library.ts';
import { example } from '../src/lib/server/resources.ts';
import { create, save, loadDocument } from '../src/lib/server/editorial.ts';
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
const read = (id: string) => transaction((c) => detail(c, id));
const png = (background: string) =>
  sharp({ create: { width: 96, height: 72, channels: 3, background } })
    .png()
    .toBuffer();
try {
  for (const name of ['migrate', 'import']) execFileSync(process.execPath, ['scripts/' + name + '.ts']);
  const sample = (await loadDocument('blog-demo')).document.draft;

  await test('S1 · reindex retains a link to a historical path used in a later revision', async () => {
    const page = (key: string, de: string, sections: Fields[] = []) =>
      transaction((c) =>
        identity(c, 'page', key, {
          position: { slug: trans(de, key) },
          title: trans(key, key),
          sections
        })
      );
    const release = (d: Item) =>
      transaction(async (c) => {
        const r = await prepare(c, [{ id: d.id, version: d.version }]);
        await activate(c, r);
      });
    const ships = await page('ships', 'schiffe');
    await release(ships);
    const moved = await transaction((c) =>
      change(c, ships, { ...ships.draft, position: { slug: trans('boote', 'boats') } })
    );
    await release(moved);
    const source = await page('voyage', 'reise', [
      {
        id: 'text',
        type: 'richText',
        blocks: [{ text: [{ type: 'link', text: 'Fahrt', href: '/de/schiffe' }] }]
      }
    ]);
    await release(source);
    const readLinks = () =>
      sql(
        'SELECT locale,pointer,target_id,issue FROM content_refs WHERE source_id=$1 AND revision_id IS NOT NULL ORDER BY locale,pointer',
        [source.id]
      );
    const before = await readLinks();
    assert.equal(before.length, 2);
    assert.ok(before.every((row) => row.target_id === ships.id && !row.issue));
    await transaction((c) => reindex(c));
    await transaction((c) => reindex(c));
    assert.deepEqual(await readLinks(), before);
    const later = await transaction((c) =>
      change(c, moved, { ...moved.draft, position: { slug: trans('flotte', 'fleet') } })
    );
    await release(later);
    await transaction((c) => reindex(c));
    assert.deepEqual(await readLinks(), before);
  });
  await test('S2 · a private PDF with active previews must not appear as unused', async () => {
    const doc = await receive(data('probe.pdf', pdf(3)));
    const r = await example({
      profile: 'document',
      name: 'Jahrbuch',
      source: doc.file,
      pages: [3, 1],
      action: 'prepare'
    });
    const card = async (usage: string) =>
      (await browse(new URLSearchParams({ usage }))).rows.find((x) => x.id === doc.id);
    assert.equal((await card('draft'))?.uses, 8);
    await transaction((c) => activate(c, r.candidate!));
    const uses = (await read(doc.id)).uses.filter((u) => u.stage === 'Aktiv');
    assert.ok(uses.length > 0);
    assert.equal(uses.length, 8);
    assert.deepEqual((await card('live'))?.live, [1]);
    const remove = [
      ...new Map(uses.map((u) => [u.id, { id: u.id, version: u.version, remove: true }])).values()
    ];
    await transaction(async (c) => activate(c, await prepare(c, remove)));
    assert.ok(await card('history'));
    assert.equal(await card('live'), undefined);
    await transaction(async (c) => rollback(c, r.candidate!, (await state(c)).generation));
    assert.equal(
      (await reader.query('select id from delivery_images where id=$1', [doc.file])).rowCount,
      0
    );
    assert.equal(
      (await browse(new URLSearchParams('usage=unused'))).rows.some((x) => x.id === doc.id),
      false
    );
  });
  await test('S3 · a DE-only replacement keeps the released EN alternative text and file', async () => {
    const m = await receive(data('v1.png', await png('#345')));
    const set = async (alt: string) => {
      const i = await read(m.id);
      await commandFor({
        id: m.id,
        action: 'save',
        version: i.version,
        meta: { ...i.meta, alt: trans('Lokaler Text', alt) }
      });
    };
    await set('Early light');
    const draft = {
      ...structuredClone(sample),
      id: await create(),
      title: trans('Beispiel', 'Test'),
      slugs: trans('blog/beispiel', 'blog/test')
    };
    draft.image.src = privateUrl(m.file);
    draft.image.alt = trans('Lokaler Text', '');
    draft.sections[1].comparison.a.image.src = draft.image.src;
    draft.sections[1].comparison.a.image.alt = trans('', '');
    const form = new FormData();
    form.set('draft', JSON.stringify(draft));
    form.set('version', '1');
    await save(draft.id, form, true);
    const output = async () =>
      (await sql("select post from delivery_posts where locale='en' and slug=$1", [draft.slugs.en]))[0]
        .post.image;
    const before = await output();
    assert.ok(before.src.endsWith('/media/' + m.file));
    assert.equal(before.alt, 'Early light');
    const v2 = await receive(data('v2.png', await png('#894'), m.id, (await read(m.id)).version));
    await set('Evening light');
    const i = await read(m.id);
    const pick = i.uses.find(
      (u) =>
        u.stage === 'Entwurf' && u.key === draft.id && u.locale === 'de' && u.pointer === '/image/src'
    );
    assert.ok(pick);
    const op = await commandFor({
      action: 'replace',
      id: m.id,
      version: i.version,
      generation: i.generation,
      file: v2.file,
      picks: [pick],
      review: true
    });
    assert.ok('candidate' in op && op.candidate);
    const cid = op.candidate;
    await transaction((c) => activate(c, cid));
    const german = (
      await sql("select post from delivery_posts where locale='de' and slug=$1", [draft.slugs.de])
    )[0].post.image;
    assert.ok(german.src.endsWith('/media/' + v2.file));
    assert.equal(german.alt, 'Lokaler Text');
    const after = await output();
    assert.equal(after.src, before.src);
    assert.equal(after.alt, before.alt);
    const activeEnglish = async () =>
      (await sql("select post from delivery_posts where locale='en' and slug=$1", [draft.slugs.en]))[0]
        .post;
    assert.equal((await activeEnglish()).sections[1].comparison.a.image.alt, 'Early light');
    const next = await read(m.id);
    const pickEn = next.uses.find(
      (u) => u.stage === 'Entwurf' && u.locale === 'en' && u.pointer === '/image/src'
    )!;
    const changed = await commandFor({
      action: 'replace',
      id: m.id,
      version: next.version,
      generation: next.generation,
      file: v2.file,
      picks: [pickEn],
      review: true,
      adopt: true
    });
    assert.ok('candidate' in changed && changed.candidate);
    const candidate = changed.candidate;
    await transaction((c) => activate(c, candidate));
    assert.equal((await output()).alt, 'Evening light');
    assert.equal((await activeEnglish()).sections[1].comparison.a.image.alt, 'Early light');
    const saved = await loadDocument(draft.id);
    assert.equal(saved.document.draft.image.alt.en, '');
    await transaction(async (c) => rollback(c, cid, (await state(c)).generation));
    assert.deepEqual(await output(), before);
    await transaction(async (c) => rollback(c, candidate, (await state(c)).generation));
    assert.equal((await output()).alt, 'Evening light');
  });
  await test('S4 · DE quick upload in the editor preserves a previously shared EN cover', async () => {
    const owner = 'review@example.invalid',
      password = randomBytes(32).toString('hex');
    await provision(owner, password);
    const origin = process.env.ORIGIN!;
    const browser = await chromium.launch();
    const server = spawn(process.execPath, ['scripts/serve.ts'], { stdio: 'inherit' });
    try {
      for (let i = 0; i < 200; i++) {
        if ((await fetch(origin + '/login').catch(() => undefined))?.ok) break;
        await delay(200);
      }
      const page = await browser.newPage({ viewport: { width: 1540, height: 980 } });
      await page.goto(origin + '/login');
      await page.getByLabel('E-Mail-Adresse').fill(owner);
      await page.getByLabel('Passwort').fill(password);
      await page.getByRole('button', { name: 'Anmelden' }).click();
      await page.waitForURL(origin + '/');
      await page.goto(origin + '/editor/blog-demo?section=&locale=de');
      await page
        .getByLabel('Titelbild hochladen', { exact: true })
        .setInputFiles({ name: 'neues.png', mimeType: 'image/png', buffer: await png('#278') });
      const saveButton = page.getByRole('button', { name: 'Speichern', exact: true });
      await expect(saveButton).toBeEnabled({ timeout: 15000 });
      await saveButton.click();
      await expect(page.locator('.feedback')).toHaveText('Alle Änderungen gespeichert', {
        timeout: 15000
      });
      const changed = (await loadDocument('blog-demo')).document.draft.image;
      assert.notEqual(localize(changed.src, 'de'), localize(sample.image.src, 'de'));
      assert.equal(localize(changed.src, 'en'), localize(sample.image.src, 'en'));
      await page.getByRole('button', { name: 'EN', exact: true }).click();
      const different = await sharp({
        create: { width: 137, height: 91, channels: 3, background: '#497' }
      })
        .png()
        .toBuffer();
      await page
        .getByLabel('Titelbild hochladen', { exact: true })
        .setInputFiles({ name: 'second.png', mimeType: 'image/png', buffer: different });
      await expect(page.locator('.picture').first().locator('option:checked')).toHaveText('second.png');
      await saveButton.click();
      await expect(page.locator('.feedback')).toHaveText('Alle Änderungen gespeichert', {
        timeout: 15000
      });
      const final = (await loadDocument('blog-demo')).document.draft.image;
      assert.deepEqual([localize(final, 'de').width, localize(final, 'en').width], [96, 137]);
      assert.equal(localize(final.src, 'de'), localize(changed.src, 'de'));
      const dark = localize(final.srcDark, 'de');
      assert.ok(dark);
      setPicture(final, 'en', true, undefined);
      assert.equal(localize(final, 'de').srcDark, dark);
      assert.equal(localize(final, 'en').srcDark, undefined);
      setPicture(final, 'de', true, undefined);
      assert.equal(final.srcDark, undefined);
    } finally {
      await browser.close();
      if (server.exitCode === null && server.signalCode === null) {
        const exited = once(server, 'exit');
        server.kill();
        await exited;
      }
    }
  });
} finally {
  await db.end();
  await reader.end();
}
