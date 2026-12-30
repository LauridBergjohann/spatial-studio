import { input, password } from '@inquirer/prompts';
import { provision } from './provision.ts';
import { db } from '../src/lib/server/db.ts';

try {
  if ((await db.query('SELECT 1 FROM "user"')).rowCount) {
    console.log('Eigentümerkonto bereits eingerichtet.');
  } else {
    const email = await input({
      message: 'Lokale E-Mail-Adresse',
      validate: (v) => /^\S+@\S+\.\S+$/.test(v)
    });
    const secret = await password({
      message: 'Passwort (12–128 Zeichen)',
      validate: (v) => v.length >= 12 && v.length <= 128
    });
    if (secret !== (await password({ message: 'Passwort bestätigen' })))
      throw new Error('Passwörter stimmen nicht überein.');
    await provision(email, secret);
    console.log('Eigentümerkonto eingerichtet.');
  }
} finally {
  await db.end();
}
