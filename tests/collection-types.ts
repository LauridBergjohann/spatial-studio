import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium, expect } from '@playwright/test';
import { db, transaction } from '../src/lib/server/db.ts';
import { state } from '../src/lib/server/publication.ts';
import { owner } from './browser-owner.ts';
import { join, isAbsolute } from 'node:path';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const initial = await transaction(state);
const browser = await chromium.launch({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  timeout: 180000
});
const { page: p, close } = await owner(browser);
const e = expect.configure({ timeout: 60000 });
p.setDefaultTimeout(75000);
const errors: string[] = [];
p.on('pageerror', (err) => {
  errors.push(err.message);
  console.log(err.message.slice(0, 200));
});
const shot = async (name: string) => {
  const dir = process.env.TEST_SHOTS;
  if (dir) {
    assert.ok(isAbsolute(dir));
    await p.screenshot({ path: join(dir, name + '.png') });
  }
};
const b = (name: string) => p.getByRole('button', { name, exact: true });
try {
  await p.goto('/sammlungen/typen', { waitUntil: 'domcontentloaded' });
  await e(p.getByLabel('Startwert für neue Modelle')).toHaveValue('6');
  await b('+ Neuer Typ').click();
  await p.getByLabel('Name des Sammlungstyps').fill('Tests ' + randomUUID().slice(-6));
  for (const [name, type] of [
    ['Sichtfeld', 'number'],
    ['Beschreibung', 'translated'],
    ['Steuerung', 'choice'],
    ['Schatten', 'toggle']
  ]) {
    await b('Feld hinzufügen').click();
    await p.getByLabel('Feldname').last().fill(name);
    await p.getByLabel('Feldtyp').last().selectOption(type);
    if (type === 'choice') await p.getByLabel(/Auswahlmöglichkeiten/).fill('Maus\nTastatur');
  }
  await b('Felder speichern').click();
  await e(p.getByRole('status')).toContainText('Felder gespeichert');
  await shot('Feldtypen');
  await b('Einträge').click();
  await p.getByLabel('Titel · DE').fill('Test');
  await p.getByLabel('Sichtfeld').fill('42');
  await p.getByLabel('Beschreibung · DE').fill('Deutsch');
  await b('EN').click();
  await p.getByLabel('Beschreibung · EN').fill('English');
  await p.getByLabel('Steuerung').selectOption({ label: 'Maus' });
  await p.getByLabel('Schatten').selectOption('false');
  await b('Entwurf speichern').click();
  await e(p.getByRole('status')).toContainText('Privater Entwurf gespeichert');
  await p.reload();
  await e(p.getByLabel('Beschreibung · DE')).toHaveValue('Deutsch');
  await e(p.getByLabel('Sichtfeld')).toHaveValue('42');
  await e(p.getByLabel('Schatten')).toHaveValue('false');
  await e(p.getByLabel('Steuerung')).toHaveValue('Maus');
  await shot('Eigene-Sammlung');
  await b('EN').click();
  await e(p.getByLabel('Beschreibung · EN')).toHaveValue('English');
  await p.setViewportSize({ width: 390, height: 844 });
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  p.once('dialog', (d) => d.accept());
  await b('Entwurf verwerfen').click();
  await e(p.getByRole('status')).toContainText('Entwurf verworfen');
  assert.deepEqual(errors, []);
  assert.deepEqual(await transaction(state), initial);
  console.log(
    'Created custom collection, four field types, two languages, saved, reloaded and removed private example'
  );
} catch (err) {
  console.log((await p.locator('body').innerText()).slice(-530));
  await shot('Typen-Diagnose');
  throw err;
} finally {
  await close();
  await browser.close();
  await db.end();
}
