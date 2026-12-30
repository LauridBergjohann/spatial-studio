import { randomUUID, randomBytes } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdir } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { checkConfig, db, reader, transaction } from '../src/lib/server/db.ts';
import { activate, prepare, reindex, state, rollback } from '../src/lib/server/publication.ts';
import { receive, commandFor, detail } from '../src/lib/server/library.ts';
import { example } from '../src/lib/server/resources.ts';
import { provision } from '../scripts/provision.ts';

assert.equal(process.env.STUDIO_INSTANCE, 'test');
checkConfig();
const origin = process.env.ORIGIN!,
  owner = 'resources@example.invalid',
  password = randomBytes(32).toString('hex');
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
const go = async (candidate: string) => transaction((c) => activate(c, candidate));
const back = async (r: string) => {
  const a = await transaction(state);
  return transaction((c) => rollback(c, r, a.generation));
};
const info = (id: string) => transaction((c) => detail(c, id));
execFileSync(process.execPath, ['scripts/migrate.ts'], { stdio: 'inherit' });
await mkdir('.local/test', { recursive: true });
await provision(owner, password);
const server = spawn(process.execPath, ['scripts/serve.ts'], { windowsHide: true, stdio: 'inherit' });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
page.setDefaultTimeout(45000);
try {
  for (let i = 0; i < 240; i++) {
    if ((await fetch(origin + '/login').catch(() => undefined))?.ok) break;
    await delay(400);
  }
  const doc = await receive(data('Ausgabe.pdf', pdf(3)));
  const options = {
    profile: 'document',
    name: 'Jahrbuch',
    source: doc.file,
    pages: [3, 1],
    action: 'prepare'
  };
  const proof = await example({ ...options, action: 'generate' });
  const images = proof.images!;
  assert.deepEqual(
    images.map((x) => x.page),
    [3, 1]
  );
  for (const { file } of images) await status(file);
  const release = await example(options);
  assert.ok(release.candidate);
  await go(release.candidate);
  await status(doc.file);
  for (const { file } of images) await status(file, 200, 'image/png');
  const sql = async (q: string, args: unknown[] = []) => (await db.query(q, args)).rows;
  assert.equal(
    (
      await sql("SELECT * FROM release_files WHERE release_id=$1 AND pointer LIKE '/resourceId/%'", [
        release.candidate
      ])
    ).length,
    4
  );
  const second = await receive(data('Kurzfassung.pdf', pdf(2), doc.id));
  const change = { ...options, id: release.id, version: 1, source: second.file };
  await assert.rejects(example(change), /Fehlende Seiten/);
  await status(images[0].file, 200, 'image/png');
  const next = await example({ ...change, pages: [2, 1], download: true });
  await status(second.file);
  await go(next.candidate!);
  const download = await status(second.file, 200, 'application/pdf');
  assert.match(download.headers.get('content-disposition')!, /attachment/);
  await back(release.candidate);
  await status(doc.file);
  await transaction(async (c) => {
    await reindex(c);
    await reindex(c);
  });
  const linked = await info(doc.id);
  assert.ok(linked.uses.some((u) => u.stage === 'Entwurf' && u.pointer.startsWith('/resourceId/')));
  assert.ok(linked.uses.some((u) => u.stage === 'Aktiv' && u.pointer.startsWith('/resourceId/')));
  console.log(
    'G PDF versions, page order, private source, optional download, inherited timeline and rollback OK'
  );
  await page.goto(origin + '/login');
  await page.getByLabel('E-Mail-Adresse').fill(owner);
  await page.getByLabel('Passwort').fill(password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await page.waitForURL(origin + '/');
  await page.goto(origin + '/medien/freigaben');
  const btn = (name: string) => page.getByRole('button', { name, exact: true });
  await page.locator('aside button').filter({ hasText: 'Jahrbuch' }).click();
  await page.getByLabel('PDF-Quelle Version').waitFor();
  await page.getByLabel('Seiten in gewünschter Reihenfolge').fill('2, 3');
  await btn('Seitenvorschau erzeugen').click();
  await expect(page.getByRole('alert')).toContainText('Fehlende Seiten', { timeout: 30000 });
  await page.getByLabel('Seiten in gewünschter Reihenfolge').fill('2, 1');
  await btn('Seitenvorschau erzeugen').click();
  await expect(page.locator('.previews img')).toHaveCount(2, { timeout: 45000 });
  await page.evaluate(() => Promise.all(Array.from(document.images, (img) => img.decode())));
  await page.screenshot({ path: '.local/test/media-pdf.png', fullPage: true });
  console.log('G browser validates missing page and shows two ordered previews');
  const movie = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 90;
    const ctx = canvas.getContext('2d')!;
    const stream = canvas.captureStream(12);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    const done = new Promise<void>((ok) => (recorder.onstop = () => ok()));
    recorder.start();
    for (let n = 0; n < 10; n++) {
      ctx.fillStyle = n % 2 ? '#2a606c' : '#d09162';
      ctx.fillRect(0, 0, 160, 90);
      await new Promise((r) => setTimeout(r, 110));
    }
    recorder.stop();
    await done;
    stream.getTracks().forEach((t) => t.stop());
    return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()));
  });
  const film = await receive(data('Film.webm', Buffer.from(movie)));
  await assert.rejects(receive(data('Film.webm', Buffer.from('bad'))), /Videospur/);
  const poster = await receive(
    data(
      'Titel.png',
      await sharp({ create: { width: 160, height: 90, channels: 3, background: '#198477' } })
        .png()
        .toBuffer()
    )
  );
  const local = {
    name: 'Kurzfilm',
    profile: 'video',
    action: 'prepare',
    files: { video: film.file, poster: poster.file }
  };
  await assert.rejects(example({ ...local, files: { video: film.file } }), /poster/);
  const filmRelease = await example(local);
  await status(film.file);
  await go(filmRelease.candidate!);
  await status(poster.file, 200, 'image/png');
  const fragment = await status(film.file, 206, 'video/webm', { Range: 'bytes=3-20' });
  assert.equal(fragment.headers.get('content-range'), 'bytes 3-20/' + movie.length);
  assert.deepEqual(Buffer.from(await fragment.arrayBuffer()), Buffer.from(movie.slice(3, 21)));
  await status(film.file, 416, undefined, { Range: 'bytes=999999999-' });
  await page.goto(origin + '/medien');
  await page.evaluate(async (id) => {
    const v = document.createElement('video');
    v.src = '/media/' + id;
    v.muted = true;
    await v.play();
    if (v.videoWidth !== 160 || v.videoHeight !== 90) throw Error('Playback');
    v.pause();
  }, film.file);
  const remote = {
    name: 'Projektfilm',
    profile: 'external',
    action: 'prepare',
    files: { poster: poster.file },
    url: 'https://example.invalid/project.webm'
  };
  await assert.rejects(example({ ...remote, url: 'file:///test' }), /HTTPS/);
  const ext = await example(remote);
  await go(ext.candidate!);
  assert.equal(
    (
      await sql('SELECT * FROM release_files WHERE release_id=$1 AND document_id=$2', [
        ext.candidate,
        ext.id
      ])
    ).length,
    2
  );
  console.log('H WebM playback, exact ranges, invalid range, mandatory poster and external source OK');

  function glb(group: string, role: string) {
    const positions =
      role === 'low'
        ? [0, 0, 0, 1, 0, 0, 1, 1, 0]
        : [0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0];
    const bin = Buffer.from(new Float32Array(positions).buffer);
    const json = JSON.stringify({
      asset: { version: '2.0', extras: { group, role } },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      buffers: [{ byteLength: bin.length }],
      bufferViews: [{ buffer: 0, byteLength: bin.length }],
      accessors: [
        {
          bufferView: 0,
          componentType: 5126,
          type: 'VEC3',
          count: positions.length / 3,
          min: [0, 0, 0],
          max: [1, 1, 0]
        }
      ],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }]
    });
    const header = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4));
    const u = (...a: number[]) => Buffer.from(new Uint32Array(a).buffer);
    return Buffer.concat([
      u(0x46546c67, 2, 28 + header.length + bin.length, header.length, 0x4e4f534a),
      header,
      u(bin.length, 0x004e4942),
      bin
    ]);
  }
  const env = await receive(
    data(
      'Himmel.hdr',
      Buffer.concat([
        Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 4\n'),
        Buffer.alloc(32, 123)
      ])
    )
  );
  await assert.rejects(receive(data('Bad.hdr', Buffer.alloc(2))), /HDR/);
  await assert.rejects(receive(data('Bad.glb', glb('one', 'low').subarray(0, 104))), /GLB/);
  const sky = await example({
    name: 'Abend',
    profile: 'environment',
    files: { environment: env.file },
    action: 'prepare'
  });
  await go(sky.candidate!);
  await status(env.file, 200, 'image/vnd.radiance');
  const groups: Record<string, { id: string; file: string }> = {};
  async function packageFor(group: string) {
    const files: Record<string, string> = {};
    const sources: Record<string, Buffer> = {
      low: glb(group, 'low'),
      high: glb(group, 'high'),
      assembly: Buffer.from(
        JSON.stringify({ role: 'assembly', group, steps: [{ part: 'base', order: 1 }] })
      ),
      inspection: Buffer.from(
        JSON.stringify({ role: 'inspection', group, points: [{ part: 'base', label: 'Grundplatte' }] })
      ),
      poster: await sharp({
        create: {
          width: 320,
          height: 180,
          channels: 3,
          background: group === 'atlas-1' ? '#225578' : '#673845'
        }
      })
        .png()
        .toBuffer()
    };
    for (const [role, bytes] of Object.entries(sources)) {
      const name =
        role + (['low', 'high'].includes(role) ? '.glb' : role === 'poster' ? '.png' : '.json');
      groups[role] = await receive(data(name, bytes, groups[role]?.id));
      files[role] = groups[role].file;
    }
    return files;
  }
  const first = await packageFor('atlas-1');
  const model = { name: 'Atlas', profile: 'model', group: 'atlas-1', action: 'prepare', files: first };
  await assert.rejects(example({ ...model, files: { low: first.low } }), /high/);
  const release1 = await example(model);
  await go(release1.candidate!);
  const secondModel = await packageFor('atlas-2');
  const update = { ...model, id: release1.id, version: 1, group: 'atlas-2', files: secondModel };
  await assert.rejects(example({ ...update, files: { ...secondModel, low: first.low } }), /Gruppe/);
  const release2 = await example(update);
  for (const file of Object.values(secondModel)) await status(file);
  await go(release2.candidate!);
  for (const [role, file] of Object.entries(secondModel))
    await status(
      file,
      200,
      role === 'poster'
        ? 'image/png'
        : ['low', 'high'].includes(role)
          ? 'model/gltf-binary'
          : 'application/json'
    );
  const effective = async () =>
    (
      await sql(
        'SELECT DISTINCT file_id FROM release_files JOIN activations USING(release_id) JOIN active_release USING(generation) WHERE document_id=$1 ORDER BY 1',
        [release1.id]
      )
    ).map((x) => x.file_id);
  assert.deepEqual(await effective(), Object.values(secondModel).sort());
  await back(release1.candidate!);
  assert.deepEqual(await effective(), Object.values(first).sort());
  const fetched: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/private/')) fetched.push(req.url());
  });
  await page.goto(origin + '/medien');
  await page.locator('.card').first().waitFor();
  await page.waitForLoadState('networkidle');
  assert.equal(fetched.length, 0);
  await page.goto(origin + '/medien/freigaben');
  await page.locator('aside button').filter({ hasText: 'Atlas' }).click();
  await page.getByLabel('Geometrie · Hoch Version').waitFor();
  await page.locator('.file img').waitFor();
  await page.screenshot({ path: '.local/test/media-modell.png', fullPage: true });
  console.log(
    'H GLB, HDR, JSON, complete models, mismatched and partial rejection, rollback, no private downloads OK'
  );

  await back(next.candidate!);
  const old = await info(doc.id);
  await commandFor({
    id: doc.id,
    version: old.version,
    action: 'block',
    generation: old.generation,
    file: doc.file
  });
  await status(images[0].file);
  await assert.rejects(back(release.candidate), /gesperrt/);
  await status(second.file, 200, 'application/pdf');
  console.log('I derived files denied at the origin and rollback blocked');
} finally {
  await browser.close();
  server.kill();
  await Promise.all([db.end(), reader.end()]);
}
