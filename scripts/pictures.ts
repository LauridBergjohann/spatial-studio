import { transaction, db } from '../src/lib/server/db.ts';
import { imagePlan } from '../src/lib/server/pictures.ts';
import { requireValue } from '../src/lib/server/records.ts';
try {
  const [mode, hash] = process.argv.slice(2);
  requireValue(
    mode === 'plan' || (mode === 'apply' && /^[a-f0-9]{64}$/.test(hash)),
    'pictures plan | apply HASH'
  );
  const data = await transaction(async (c) => {
    if (mode === 'plan') await c.query('SET TRANSACTION READ ONLY');
    return imagePlan(c, mode === 'apply' ? hash : undefined);
  });
  console.log(JSON.stringify(data));
} finally {
  await db.end();
}
