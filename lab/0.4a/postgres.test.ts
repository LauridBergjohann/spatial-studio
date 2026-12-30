import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { consumers, preview, type Release } from './preview.ts';
import { parent, menu, additions, catalog, stages, scene, model2, data, model1 } from './examples.ts';

const docker = (...args: string[]) =>
  execFileSync('docker', args, { encoding: 'utf8', windowsHide: true }).trim();
const nonce = () => randomBytes(12).toString('hex');

// A new disposable cluster only. Never read project credentials, reuse a name or
// fall back to a configured application port, volume or remote Docker service.
async function isolated(run: (a: pg.Client, b: pg.Client) => Promise<void>) {
  assert.ok(!process.env.DOCKER_HOST && !process.env.DOCKER_CONTEXT);
  assert.match(
    docker('context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'),
    /^(npipe:\/\/\/\/\.\/pipe\/|unix:\/\/\/)/
  );
  const database = 'lab_' + nonce(),
    user = 'lab_owner',
    password = nonce() + nonce();
  const container = execFileSync(
    'docker',
    [
      'run',
      '--rm',
      '--pull=never',
      '-d',
      '--name',
      database,
      '--tmpfs',
      '/var/lib/postgresql:rw',
      '-p',
      '127.0.0.1::5432',
      '-e',
      'POSTGRES_PASSWORD',
      '-e',
      'POSTGRES_USER=' + user,
      '-e',
      'POSTGRES_DB=' + database,
      'postgres:18-alpine'
    ],
    { env: { ...process.env, POSTGRES_PASSWORD: password }, encoding: 'utf8', windowsHide: true }
  ).trim();
  assert.match(container, /^[0-9a-f]{64}$/);
  const clients: pg.Client[] = [];
  try {
    assert.equal(docker('inspect', '--format', '{{.Name}}', container), '/' + database);
    const binding = docker('port', container, '5432/tcp');
    assert.match(binding, /^127\.0\.0\.1:\d+$/);
    const port = Number(binding.split(':')[1]);
    assert.ok(port > 1024 && ![5481, 5494].includes(port));
    for (let i = 0; i < 80; i++) {
      try {
        docker('exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', user, '-d', database);
        break;
      } catch (e) {
        if (i === 79) throw e;
        await delay(400);
      }
    }
    for (let i = 0; i < 2; i++) {
      const client = new pg.Client({
        host: '127.0.0.1',
        database,
        user,
        password,
        port,
        ssl: false,
        connectionTimeoutMillis: 5000,
        statement_timeout: 8000
      });
      clients.push(client);
      await client.connect();
      assert.deepEqual(
        (await client.query('select current_database() as db,current_user as name')).rows,
        [{ db: database, name: user }]
      );
    }
    await run(clients[0], clients[1]);
  } finally {
    await Promise.allSettled(clients.map((c) => c.end()));
    docker('stop', '-t', '2', container);
  }
}

// Minimal relational experiment. The JSON payload stands in for all immutable
// members and outputs. No application DDL or persistent migrations in this lab.
const setup = `
 CREATE TABLE candidate(id text PRIMARY KEY, payload jsonb NOT NULL);
 CREATE TABLE active(singleton boolean PRIMARY KEY CHECK(singleton),
   id text NOT NULL REFERENCES candidate, generation integer NOT NULL);
 CREATE TABLE visibility(file_id text PRIMARY KEY);
 CREATE TABLE draft(id text PRIMARY KEY, version int NOT NULL, body jsonb NOT NULL);
 INSERT INTO draft VALUES('menu',1,'{}');
`;
const visible = async (c: pg.Client) =>
  (
    await c.query<{ id: string; generation: number; payload: Release }>(
      'select id,generation,payload from active join candidate using(id)'
    )
  ).rows[0];
async function prepare(c: pg.Client, id: string, r: Release) {
  await c.query('insert into candidate values($1,$2)', [id, r]);
}
async function flip(c: pg.Client, id: string, generation: number, interrupt = false) {
  try {
    const result = await c.query('update active set id=$1,generation=generation+1 where generation=$2', [
      id,
      generation
    ]);
    if (result.rowCount !== 1) {
      await c.query('rollback');
      return false;
    }
    await c.query(
      `insert into visibility select distinct edge->>'target' from candidate,
    jsonb_array_elements(payload->'uses') edge where id=$1 and edge->>'relation'='file'
    on conflict do nothing`,
      [id]
    );
    if (interrupt) throw Error('interrupted before commit');
    await c.query('commit');
    return true;
  } catch (error) {
    await c.query('rollback');
    throw error;
  }
}

test('PostgreSQL – competing sessions, atomic visibility, complete rollback and ABA protection', async () => {
  await isolated(async (a, b) => {
    await a.query(setup);
    const edit = 'update draft set body=$1,version=version+1 where id=$2 and version=$3';
    const saves = await Promise.all([a, b].map((c, i) => c.query(edit, [{ name: i }, 'menu', 1])));
    assert.deepEqual(saves.map((r) => r.rowCount).sort(), [0, 1]);
    const first = preview(undefined, [parent, menu], {});
    const together = preview(first, additions, {});
    const rival = preview(first, [{ ...menu, rev: 2, items: [] }], {});
    await prepare(a, 'base', first);
    await prepare(a, 'together', together);
    await prepare(b, 'rival', rival);
    await a.query("insert into active values(true,'base',1)");
    await Promise.all([a, b].map((c) => c.query('begin isolation level read committed')));
    const [left, right] = await Promise.all([visible(a), visible(b)]);
    assert.deepEqual(left, right);
    const wins = await Promise.all([
      flip(a, 'together', left.generation),
      flip(b, 'rival', right.generation)
    ]);
    assert.deepEqual([...wins].sort(), [false, true]);
    const current = await visible(a);
    assert.deepEqual(current.payload, wins[0] ? together : rival);
    assert.equal(current.generation, 2);
    const before = preview(first, [...stages, ...additions], catalog);
    await prepare(a, 'before', before);
    await a.query('begin');
    await assert.rejects(flip(a, 'before', 2, true), /interrupted/);
    assert.deepEqual(await visible(b), current);
    assert.equal((await b.query('select * from visibility')).rowCount, 0);
    await a.query('begin');
    assert.ok(await flip(a, 'before', 2));
    assert.deepEqual((await visible(b)).payload, before);
    assert.equal((await b.query('select * from visibility')).rowCount, 5);
    const after = preview(before, [model2, scene('desk', 8, 2)], catalog);
    await prepare(a, 'after', after);
    await a.query('begin');
    assert.ok(await flip(a, 'after', 3));
    const live = (await visible(b)).payload;
    assert.notDeepEqual(data(live, 'desk'), data(before, 'desk'));
    assert.deepEqual(consumers(live, model2.files.high.file), ['home', 'workshop']);
    await b.query('begin');
    assert.ok(await flip(b, 'before', 4));
    const back = await visible(a);
    assert.deepEqual(back.payload, before);
    assert.deepEqual(consumers(back.payload, model1.files.high.file), ['home', 'workshop']);
    // A stale candidate was built against "before", which is active again.
    await a.query('begin');
    assert.equal(await flip(a, 'rival', 3), false);
    assert.deepEqual(await visible(b), back);
    assert.equal(back.generation, 5);
  });
});
