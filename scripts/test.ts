import { randomBytes } from 'node:crypto';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

import assert from 'node:assert/strict';

const name = process.env.STUDIO_DATABASE!;
assert.ok(
  process.env.STUDIO_INSTANCE === 'test' && /^studio_test_[a-f0-9]{12}$/.test(name),
  'Use scripts/isolated.ts'
);
const origin = process.env.ORIGIN!,
  email = 'test@example.invalid',
  password = randomBytes(32).toString('hex');
const { db, reader, database } = await import('../src/lib/server/db.ts');
assert.equal(database, name);
const { provision } = await import('./provision.ts');

const run = (...args: string[]) => execFileSync(process.execPath, args, { stdio: 'inherit' });
let server: ChildProcess;
async function stop() {
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
}
async function restart() {
  await stop();
  server = spawn(process.execPath, ['scripts/serve.ts'], { stdio: 'inherit', windowsHide: true });
  for (let i = 0; i < 240; i++) {
    if (server.exitCode !== null) throw new Error('Serverstart fehlgeschlagen.');
    if ((await fetch(origin + '/login').catch(() => null))?.ok) return;
    await delay(150);
  }
  throw new Error('Server nicht erreichbar.');
}
async function runTests() {
  await mkdir('.local/test', { recursive: true });
  if (process.argv[2]) {
    process.env.STUDIO_CATALOG = '.local/test/' + name + '.json';
    run('scripts/catalog.ts', '../bergjohann-com-studio-test', process.env.STUDIO_CATALOG);
  }
  run('scripts/migrate.ts');
  await provision(email, password);
  if (process.argv[2] === '--migration') {
    return (await import('../tests/migration.ts')).migration();
  }
  const integration = process.argv[2] === '--integration';
  const args = integration ? ['../bergjohann-com-studio-test'] : process.argv.slice(2);
  run('scripts/import.ts', ...args);
  run('scripts/import.ts', ...args);
  const { draft } = (await db.query('SELECT * FROM documents')).rows[0];
  assert.equal((await db.query('SELECT * FROM documents')).rowCount, 1);
  assert.equal((await db.query('SELECT * FROM assets')).rowCount, 2);
  await assert.rejects(reader.query('SELECT * FROM documents'), { code: '42501' });
  await assert.rejects(reader.query('SELECT * FROM assets'), { code: '42501' });
  await assert.rejects(reader.query('UPDATE published_documents SET slug=slug'), { code: '42501' });
  if (integration) {
    (await import('../tests/migration.ts')).verifyPilot();
    const { websiteWorkflow } = await import('../tests/website.ts');
    await websiteWorkflow({ origin, email, password, draft, stop, restart });
  } else {
    await restart();
    const api = '/api/v1/posts';
    const delivery = (path = '', locale = 'de', method = 'GET') =>
      fetch(origin + api + path + '?locale=' + locale, {
        method,
        headers: { Authorization: 'Bearer ' + process.env.DELIVERY_KEY }
      });
    const detail = '/' + draft.slugs.de;
    if (args.length) {
      assert.equal(draft.publishedAt, '2026-11-01T00:00:00+01:00');
      assert.deepEqual(
        draft.sections.map((s: { type: string }) => s.type),
        ['richText', 'richText', 'comparison', 'richText', 'richText']
      );
    }
    assert.equal(draft.status, 'draft');
    assert.equal((await delivery(detail)).status, 404);
    assert.equal((await fetch(origin + draft.image.src)).status, 401);
    assert.equal((await fetch(origin + '/editor/' + draft.id, { redirect: 'manual' })).status, 303);
    const login = await fetch(origin + '/login', {
      method: 'POST',
      headers: { Origin: origin, accept: 'text/html' },
      body: new URLSearchParams({ email, password }),
      redirect: 'manual'
    });
    assert.equal(login.status, 303);
    const cookie = login.headers
      .getSetCookie()
      .map((s) => s.split(';')[0])
      .join('; ');
    assert.ok(cookie);
    const post = async (d: typeof draft, v: number, action = 'publish') =>
      fetch(origin + '/editor/' + d.id + '?/' + action, {
        method: 'POST',
        headers: { Origin: origin, cookie, accept: 'application/json', 'x-sveltekit-action': 'true' },
        body: new URLSearchParams({ draft: JSON.stringify(d), version: String(v) })
      });
    await (await import('../tests/browser.ts')).publishInBrowser(origin, email, password, draft);

    for (const lang of ['de', 'en']) {
      const post = await (await delivery('/' + draft.slugs[lang], lang)).json();
      assert.equal(post.title, draft.title[lang]);
      assert.equal(post.sections.length, draft.sections.length);
      assert.equal((await fetch(post.image.src)).status, 200);
      assert.equal((await fetch(post.image.srcDark)).status, 200);
    }
    run('scripts/client.ts', 'de');
    await (await import('../tests/releases.ts')).releases(origin, cookie, draft, post, delivery);
    await (
      await import('../tests/browser.ts')
    ).browserWorkflow(
      origin,
      email,
      password,
      { ...draft, title: { ...draft.title, de: 'Zweite Ausgabe' } },
      restart
    );

    run('scripts/import.ts', ...args);
    assert.equal(
      (await db.query('SELECT draft FROM documents WHERE id=$1', [draft.id])).rows[0].draft.title.de,
      'Zweite Ausgabe'
    );
    console.log('Import, Rollen, Sitzung, Freigabe und unabhängiger Abruf erfolgreich.');
  }
}
try {
  await runTests();
} finally {
  await stop();
  await Promise.all([db.end(), reader.end()]);
}
