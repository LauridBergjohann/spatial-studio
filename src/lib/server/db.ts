import pg, { type PoolClient } from 'pg';
import { resolve, dirname } from 'node:path';
import { realpathSync, existsSync, mkdirSync, lstatSync } from 'node:fs';
const e = process.env;
export const database = e.STUDIO_DATABASE ?? 'studio';
export const readerRole = database + '_reader';
export const dir = resolve(
  e.STUDIO_MEDIA_ROOT ??
    resolve(
      '.local',
      e.STUDIO_DB_PORT === '5487'
        ? 'studio-09'
        : e.STUDIO_DB_PORT === '5486'
          ? 'studio-08'
          : e.STUDIO_DB_PORT === '5485'
            ? 'studio-07'
            : e.STUDIO_DB_PORT === '5484'
              ? 'studio-06'
              : e.STUDIO_DB_PORT === '5483'
                ? 'studio-05'
                : e.STUDIO_DB_PORT === '5482'
                  ? 'studio-04b'
                  : database
    )
);
const mode = e.STUDIO_INSTANCE,
  port = Number(e.STUDIO_DB_PORT);
const test = /^studio_test_[a-f0-9]{12}$/.test(database);
const base = resolve('.local', database);
const workRoot = resolve(
  '.local',
  port === 5487
    ? 'studio-09'
    : port === 5486
      ? 'studio-08'
      : port === 5485
        ? 'studio-07'
        : port === 5484
          ? 'studio-06'
          : port === 5483
            ? 'studio-05'
            : port === 5482
              ? 'studio-04b'
              : 'studio'
);
function checkRoot() {
  let p = dir;
  while (!existsSync(p) && dirname(p) !== p) p = dirname(p);
  if (realpathSync.native(p).toLowerCase() !== p.toLowerCase() || lstatSync(p).isSymbolicLink())
    throw Error('Medienpfad verweist auf ein anderes Ziel');
}
export function checkConfig() {
  if (
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    !['test', 'local', 'rehearsal'].includes(mode ?? '') ||
    !e.STUDIO_DB_PASSWORD ||
    !e.STUDIO_READER_PASSWORD ||
    e.ORIGIN !== 'http://127.0.0.1:' + e.PORT ||
    !/^\d{4,5}$/.test(e.PORT ?? '') ||
    e.HOST !== '127.0.0.1'
  )
    throw Error('Lokale Studio-Konfiguration fehlt');
  if (
    mode === 'test'
      ? !test ||
        !e.STUDIO_MEDIA_ROOT ||
        dir !== base ||
        e.PORT === '5181' ||
        [5481, 5482, 5483, 5484, 5485, 5486, 5487].includes(port)
      : database !== 'studio' ||
        (mode === 'rehearsal' &&
          (!e.STUDIO_MEDIA_ROOT ||
            dir === base ||
            [5481, 5482, 5483, 5484, 5485, 5486, 5487].includes(port) ||
            e.PORT === '5181'))
  )
    throw Error('Widersprüchliche Testziele');
  if (mode !== 'local' && !/^\d+$/.test(e.STUDIO_SYSTEM_ID ?? '')) throw Error('Testcluster fehlt');
  if (
    mode === 'local' &&
    (e.PORT !== '5181' || ![5481, 5482, 5483, 5484, 5485, 5486, 5487].includes(port) || dir !== workRoot)
  )
    throw Error('Arbeitsziel prüfen');
  checkRoot();
}
export function mediaDirectory(create = false) {
  checkConfig();
  if (create) mkdirSync(dir, { recursive: true });
  checkRoot();
  return dir;
}
const connection = { host: '127.0.0.1', port, database, connectionTimeoutMillis: 10000 };
export async function verifyTarget(client: pg.ClientBase, user = 'studio_admin') {
  checkConfig();
  const {
    rows: [row]
  } = await client.query('select current_user u,current_database() d,inet_server_port() p');
  if (row.u !== user || row.d !== database || row.p !== 5432)
    throw Error('Unerwartete Datenbank oder Rolle');
  if (user === 'studio_admin' && e.STUDIO_SYSTEM_ID) {
    const sys = await client.query('select system_identifier::text id from pg_control_system()');
    if (sys.rows[0].id !== e.STUDIO_SYSTEM_ID) throw Error('Falscher Cluster');
  }
}
function pool(user: string, password: string | undefined) {
  return new pg.Pool({
    ...connection,
    user,
    password,
    onConnect: (client: pg.ClientBase) => verifyTarget(client, user)
  });
}
export const db = pool('studio_admin', e.STUDIO_DB_PASSWORD);
export const reader = pool(readerRole, e.STUDIO_READER_PASSWORD);
export async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  checkConfig();
  const client = await db.connect();
  try {
    await verifyTarget(client);
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
