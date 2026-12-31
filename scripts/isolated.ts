import { randomBytes } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { resolve } from 'node:path';
import { existsSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';

const docker = (...args: string[]) =>
  execFileSync('docker', args, { encoding: 'utf8', windowsHide: true }).trim();
const secret = () => randomBytes(32).toString('hex');
const test = 'studio_test_' + randomBytes(6).toString('hex'),
  password = secret();
const root = resolve('.local', test);
const [task, ...args] = process.argv.slice(2);
assert.ok(
  [
    'test',
    'media',
    'resources',
    'core',
    'upgrade',
    'review-04b',
    'review-05',
    'review-06',
    'review-08',
    'review-save'
  ].includes(task)
);
assert.ok(
  !process.env.DOCKER_HOST &&
    !process.env.DOCKER_CONTEXT &&
    !process.env.STUDIO_INSTANCE &&
    !existsSync(root)
);
assert.match(
  docker('context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'),
  /^(npipe:\/\/\/\/\.\/pipe\/|unix:\/\/\/)/
);
async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const addr = s.address();
  assert.ok(addr && typeof addr !== 'string');
  s.close();
  await once(s, 'close');
  return addr.port;
}
const http = await freePort(),
  site = await freePort();
assert.ok(http !== site);
const cid = execFileSync(
  'docker',
  [
    'run',
    '--rm',
    '--pull=never',
    '-d',
    '--name',
    test,
    '--tmpfs',
    '/var/lib/postgresql:rw',
    '-p',
    '127.0.0.1::5432',
    '-e',
    'POSTGRES_PASSWORD',
    '-e',
    'POSTGRES_USER=studio_admin',
    '-e',
    'POSTGRES_DB=' + test,
    'postgres:18-alpine'
  ],
  { encoding: 'utf8', windowsHide: true, env: { ...process.env, POSTGRES_PASSWORD: password } }
).trim();
assert.match(cid, /^[a-f0-9]{64}$/);
try {
  const binding = docker('port', cid, '5432/tcp');
  assert.match(binding, /^127\.0\.0\.1:\d+$/);
  for (let i = 0; i < 80; i++) {
    try {
      docker('exec', cid, 'pg_isready', '-h', '127.0.0.1', '-U', 'studio_admin', '-d', test);
      break;
    } catch (e) {
      if (i === 79) throw e;
      await delay(400);
    }
  }
  Object.assign(process.env, {
    HOST: '127.0.0.1',
    PORT: String(http),
    ORIGIN: 'http://127.0.0.1:' + http,
    WEBSITE_ORIGIN: 'http://127.0.0.1:' + site,
    STUDIO_INSTANCE: 'test',
    STUDIO_DATABASE: test,
    STUDIO_MEDIA_ROOT: root,
    STUDIO_DB_PORT: binding.split(':')[1],
    STUDIO_SYSTEM_ID: docker(
      'exec',
      cid,
      'psql',
      '-U',
      'studio_admin',
      '-d',
      test,
      '-Atc',
      'select system_identifier from pg_control_system()'
    ),
    STUDIO_DB_PASSWORD: password,
    STUDIO_READER_PASSWORD: secret(),
    BETTER_AUTH_SECRET: secret(),
    DELIVERY_KEY: secret(),
    BODY_SIZE_LIMIT: '13M'
  });
  const { db, verifyTarget, mediaDirectory } = await import('../src/lib/server/db.ts');
  const c = await db.connect();
  try {
    await verifyTarget(c);
    const child = spawn(
      process.execPath,
      [task === 'test' ? 'scripts/test.ts' : 'tests/' + task + '.ts', ...args],
      { windowsHide: true, stdio: 'inherit' }
    );
    const [status] = await once(child, 'exit');
    process.exitCode = status ?? 1;
    await verifyTarget(c);
    assert.equal(mediaDirectory(), root);
    if (existsSync(root)) rmSync(root, { recursive: true });
  } finally {
    c.release();
    await db.end();
  }
} finally {
  assert.equal(docker('inspect', '--format', '{{.Name}}', cid), '/' + test);
  docker('stop', '-t', '2', cid);
}
