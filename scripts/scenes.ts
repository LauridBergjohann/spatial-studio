import { transaction, db } from '../src/lib/server/db.ts';
import { ingestScenes } from '../src/lib/server/stage-source.ts';
import { activate, preview } from '../src/lib/server/publication.ts';
import { requireValue } from '../src/lib/server/records.ts';
try {
  const [mode, path, root, signature] = process.argv.slice(2);
  const result = await transaction(async (c) => {
    if (mode === 'preview' || mode === 'activate') {
      requireValue(
        (await c.query('SELECT FROM spatial_import WHERE release_id=$1', [path])).rowCount,
        'Importkandidat fehlt'
      );
      if (mode === 'activate') return activate(c, path);
      const info = await preview(c, path);
      return info.outputs
        .filter((x) => x.payload.spatial)
        .map(({ locale, payload }) => ({ locale, page: payload.id, space: payload.spatial }));
    }
    requireValue(
      mode === 'plan' || (mode === 'prepare' && signature),
      'scenes plan PACK STATIC | prepare PACK STATIC HASH | preview ID | activate ID'
    );
    if (mode === 'plan') await c.query('SET TRANSACTION READ ONLY');
    return ingestScenes(c, path, root, mode === 'prepare' ? signature : undefined);
  });
  console.log(JSON.stringify(result));
} finally {
  await db.end();
}
