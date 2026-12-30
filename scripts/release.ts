import { db, transaction } from '../src/lib/server/db.ts';
import { activate, prepare, preview, rollback, state, reindex } from '../src/lib/server/publication.ts';
import { requireValue } from '../src/lib/server/records.ts';
import { z } from 'zod';

const [command = 'status', arg, base] = process.argv.slice(2);
try {
  const result = await transaction(async (c) => {
    if (command === 'status')
      return {
        current: await state(c),
        activations: (await c.query('SELECT * FROM activations ORDER BY generation DESC LIMIT 25')).rows
      };
    if (command === 'reindex') {
      await reindex(c);
      return 'Verwendungen neu erfasst';
    }
    if (command === 'prepare') {
      const changes = z
        .array(
          z.strictObject({ id: z.uuidv7(), version: z.int().positive(), remove: z.boolean().optional() })
        )
        .min(1)
        .parse(JSON.parse(arg));
      const id = await prepare(c, changes);
      const report = await preview(c, id);
      return { id, generation: report.base, changes: report.differences, preview: '/preview/' + id };
    }
    const id = z.uuid().parse(arg);
    if (command === 'rollback') return rollback(c, id, base);
    requireValue(
      command === 'activate' && !base,
      'status | prepare <json> | activate <uuid> | rollback <uuid> <generation> | reindex'
    );
    return activate(c, id);
  });
  console.log(JSON.stringify(result, null, 2));
} finally {
  await db.end();
}
