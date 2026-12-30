import pg, { type PoolClient } from 'pg';

export const database = process.env.STUDIO_DATABASE ?? 'studio';
if (!/^studio(_test_[a-f0-9]{12})?$/.test(database)) throw new Error('Unbekannte Datenbank');
const connection = { host: '127.0.0.1', port: 5481, database, connectionTimeoutMillis: 5000 };
export const readerRole = database + '_reader';
export const db = new pg.Pool({
  ...connection,
  user: 'studio_admin',
  password: process.env.STUDIO_DB_PASSWORD
});
export const reader = new pg.Pool({
  ...connection,
  user: readerRole,
  password: process.env.STUDIO_READER_PASSWORD
});

export async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await db.connect();
  try {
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
