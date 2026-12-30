import { searchBody } from '../src/lib/server/search-body.ts';
import { readdir, readFile } from 'node:fs/promises';
import { database, db, readerRole, transaction } from '../src/lib/server/db.ts';

const password = process.env.STUDIO_READER_PASSWORD;
if (!password || !/^[0-9a-f]{64}$/.test(password)) throw new Error('Bitte npm run setup ausführen.');
try {
  await transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(5181)');
    await client.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY)');
    for (const file of (await readdir('migrations')).filter((f) => f.endsWith('.sql')).sort()) {
      if ((await client.query('SELECT 1 FROM migrations WHERE name=$1', [file])).rowCount) continue;
      await client.query(await readFile('migrations/' + file, 'utf8'));
      await client.query('INSERT INTO migrations VALUES ($1)', [file]);
      console.log(file);
    }
    // Older releases already contain the complete localized, public sections.
    const missing = await client.query(
      'SELECT document_id,locale,post FROM published_documents WHERE search_body IS NULL FOR UPDATE'
    );
    for (const row of missing.rows) {
      await client.query(
        'UPDATE published_documents SET search_body=$3 WHERE document_id=$1 AND locale=$2',
        [row.document_id, row.locale, searchBody(row.post.sections)]
      );
    }
    const exists = (await client.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [readerRole]))
      .rowCount;
    await client.query(`${exists ? 'ALTER' : 'CREATE'} ROLE ${readerRole} LOGIN PASSWORD '${password}'`);
    await client.query(`REVOKE ALL ON DATABASE ${database} FROM PUBLIC;
      GRANT CONNECT ON DATABASE ${database} TO ${readerRole};
      GRANT USAGE ON SCHEMA public TO ${readerRole};
      GRANT SELECT ON delivery_posts,delivery_images TO ${readerRole};`);
  });
} finally {
  await db.end();
}
