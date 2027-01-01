import { searchBody } from '../src/lib/server/search-body.ts';
import { readdir, readFile } from 'node:fs/promises';
import { database, db, readerRole, transaction } from '../src/lib/server/db.ts';

const password = process.env.STUDIO_READER_PASSWORD;
if (!password || !/^[0-9a-f]{64}$/.test(password)) throw new Error('Bitte npm run setup ausführen.');
try {
  await transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(5181)');
    await client.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY)');
    const expanded = (await client.query("SELECT 1 FROM migrations WHERE name='004_core.sql'")).rowCount;
    const fresh = !(await client.query("SELECT to_regclass('documents') t")).rows[0].t;
    const arg = process.argv[2];
    if (arg && arg !== '--expand') throw Error('migrate [--expand]');
    if (
      !fresh &&
      !expanded &&
      !arg &&
      (await client.query("SELECT 1 FROM migrations WHERE name='003_blog.sql'")).rowCount
    )
      throw Error('Bestehender Stand. Zuerst transfer plan, dann migrate --expand in der Kopie.');
    const installed = new Set(
      (await client.query('SELECT name FROM migrations')).rows.map((x) => x.name)
    );
    const delivery = installed.has('005_delivery.sql');
    // 005 is the switch, owned by transfer for an existing database.
    const ready =
      !arg &&
      (fresh ||
        (delivery &&
          expanded &&
          !(await client.query('SELECT 1 FROM takeovers WHERE NOT switched OR NOT validated'))
            .rowCount));
    const steps = (await readdir('migrations')).filter((f) => f.endsWith('.sql')).sort();
    if (steps.some((f, i) => !/^\d{3}_[a-z0-9_]+\.sql$/.test(f) || Number(f.slice(0, 3)) !== i + 1))
      throw Error('Migrationsreihenfolge prüfen');
    for (const file of steps) {
      if ((file >= '005' && !ready) || (file >= '004' && !fresh && !expanded && !arg)) continue;
      if ((await client.query('SELECT 1 FROM migrations WHERE name=$1', [file])).rowCount) continue;
      await client.query(await readFile('migrations/' + file, 'utf8'));
      await client.query('INSERT INTO migrations VALUES ($1)', [file]);
      if (file === '015_movies.sql') {
        const { registerVideos } = await import('../src/lib/server/videos.ts');
        await registerVideos(
          client,
          (
            await client.query(
              "SELECT draft,id,kind,source_key,version FROM content_items WHERE kind IN ('catalog','page','post','resource')"
            )
          ).rows
        );
      }
      console.log(file);
    }
    if (
      ready &&
      (await client.query("SELECT 1 FROM migrations WHERE name='006_library.sql'")).rowCount
    ) {
      const { registerFiles } = await import('../src/lib/server/publication.ts');
      await registerFiles(client);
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
    if (ready && (await client.query("SELECT to_regclass('delivery_pages') v")).rows[0].v)
      await client.query('GRANT SELECT ON delivery_pages,delivery_site TO ' + readerRole);
    if (ready && (await client.query("SELECT to_regclass('delivery_collections') v")).rows[0].v)
      await client.query('GRANT SELECT ON delivery_collections TO ' + readerRole);
    if (fresh && !arg) {
      await client.query('GRANT SELECT ON delivery_routes,delivery_articles TO ' + readerRole);
      if (process.env.STUDIO_CATALOG) {
        const pages = JSON.parse(await readFile(process.env.STUDIO_CATALOG, 'utf8')).pages;
        const { identity } = await import('../src/lib/server/records.ts');
        const { activate, prepare } = await import('../src/lib/server/publication.ts');
        const initial = [];
        for (const p of pages) {
          const row = await identity(client, 'catalog', p.id, p);
          initial.push({ id: row.id, version: row.version });
        }
        if (initial.length) await activate(client, await prepare(client, initial));
      }
    }
  });
} finally {
  await db.end();
}
