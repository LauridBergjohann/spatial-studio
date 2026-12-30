import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const key = () => randomBytes(32).toString('hex');
if (process.argv.includes('--rotate')) {
  const env = readFileSync('.env', 'utf8');
  if (!/^DELIVERY_KEY=.+$/m.test(env)) throw new Error('Leseschlüssel fehlt.');
  writeFileSync('.env', env.replace(/^DELIVERY_KEY=.+$/m, 'DELIVERY_KEY=' + key()));
  console.log('Leseschlüssel erneuert. Studio neu starten.');
} else if (!existsSync('.env')) {
  writeFileSync(
    '.env',
    [
      'HOST=127.0.0.1',
      'STUDIO_INSTANCE=local',
      'STUDIO_DB_PORT=5482',
      'STUDIO_DATABASE=studio',
      'WEBSITE_ORIGIN=http://127.0.0.1:5183',
      'PORT=5181',
      'ORIGIN=http://127.0.0.1:5181',
      'BODY_SIZE_LIMIT=13M',
      'STUDIO_DB_PASSWORD=' + key(),
      'STUDIO_READER_PASSWORD=' + key(),
      'BETTER_AUTH_SECRET=' + key(),
      'DELIVERY_KEY=' + key(),
      ''
    ].join('\n'),
    { flag: 'wx', mode: 0o600 }
  );
  console.log('Lokale .env erstellt.');
} else console.log('Vorhandene .env bleibt erhalten.');
