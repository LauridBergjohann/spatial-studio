import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { db, transaction } from '../src/lib/server/db.ts';
import { state } from '../src/lib/server/publication.ts';
import { owner } from './browser-owner.ts';
import { join, isAbsolute } from 'node:path';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const initial = await transaction(state);
const browser = await chromium.launch({
  args: [
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader'
  ],
  timeout: 180000
});
const { page: p, close } = await owner(browser);
const e = expect.configure({ timeout: 105000 });
p.setDefaultTimeout(105000);
const errors: string[] = [];
p.on('pageerror', (err) => {
  errors.push(err.message);
  console.log(err.message.slice(0, 200));
});
p.on('response', (r) => {
  if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname);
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
  const {
    rows: [post]
  } = await db.query(
    "SELECT source_key,draft->>'teaserFrom' project FROM content_items WHERE kind='post' AND draft ? 'teaserFrom' LIMIT 1"
  );
  await p.goto('/editor/' + post.source_key + '?section=&locale=en', { waitUntil: 'domcontentloaded' });
  await e(b('EN')).toHaveAttribute('aria-pressed', 'true');
  await b('DE').click();
  await b('Beitragsdaten').click();
  const cover = p.getByLabel('Titelmedium');
  await e(cover).toHaveValue(post.project);
  await e(p.locator('.intro-media')).toContainText('mp4');
  await e(p.getByRole('link', { name: /Video auf der Projektseite/ })).toHaveAttribute(
    'href',
    /\/seiten\?id=.*&section=.+/
  );
  await shot('Titelvideo');
  await cover.selectOption('own');
  await e(cover).toHaveValue('own');
  console.log('cover changed');
  await p.locator('.intro-media').getByRole('button', { name: 'Aus Medien wählen' }).click();
  await p.locator('[data-provider=html5] button').first().click();
  await e(p.getByLabel('Video-Adresse · HTTPS')).toHaveValue(/^https:/);
  console.log('Blog project source, independent media selection');
  await p.goto('/sammlungen', { waitUntil: 'domcontentloaded' });
  await e(p.locator('.gallery button').first()).toBeVisible();
  await b('Neu').click();
  const title = p.getByLabel('Modellname');
  await title.fill('Trial entry');
  const id = new URL(p.url()).searchParams.get('id');
  assert.ok(id);
  p.once('dialog', (d) => d.dismiss());
  await b('Entwurf verwerfen').click();
  await e(title).toHaveValue('Trial entry');
  await shot('Verwerfen');
  p.once('dialog', (d) => d.accept());
  await b('Entwurf verwerfen').click();
  await e(p.getByText('Entwurf verworfen', { exact: true })).toBeVisible();
  assert.equal((await db.query('SELECT FROM content_items WHERE id=$1', [id])).rowCount, 0);
  console.log('Confirmed discard, never archived or published');
  const {
    rows: [item]
  } = await db.query(
    "SELECT d.id,d.draft#>>'{title,de}' title,o.source_key name FROM content_items d JOIN content_items o ON o.draft->>'modelId'=d.id::text WHERE d.draft->>'domain'='model' AND ($1::uuid IS NULL OR d.id=$1) ORDER BY (d.draft->>'age')::int DESC LIMIT 1",
    [process.env.TEST_MODEL ?? null]
  );
  await p.goto('/sammlungen?id=' + item.id);
  await e(p.locator('.model [role=status]')).toHaveText('3D · Arbeitslicht');
  await e(b('Entwurf verwerfen')).toHaveCount(0);
  await e(p.locator('.model')).toContainText('.glb');
  await shot('Sammlung-3D');
  const canvas = p.locator('.model canvas');
  const image = await canvas.screenshot();
  await b('Nach rechts drehen').click();
  await e.poll(async () => !(await canvas.screenshot()).equals(image)).toBe(true);
  await b('Modell zentrieren').click();
  await p.locator('.model select').selectOption({ label: 'Hohe Auflösung' });
  await e(p.locator('.model [role=status]')).toHaveText('3D · Arbeitslicht');
  await e(b('Speichern')).toBeDisabled();
  console.log('Private kit GLB and high detail, rotation, no save');
  await p.goto('/raeumlich', { waitUntil: 'domcontentloaded' });
  await b('Objekte').click();
  await p.locator('.entry .line').filter({ hasText: item.name }).click();
  await e(p.locator('.model [role=status]')).toHaveText('3D · Arbeitslicht');
  await e(p.locator('.center h2')).toHaveText(item.title);
  await shot('Objekt-3D');
  await p.setViewportSize({ width: 390, height: 844 });
  await e(canvas).toBeVisible();
  await shot('Objekt-Mobil');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await p.setViewportSize({ width: 1480, height: 940 });
  await b('Zurück zur Szene').click();
  await e(p.locator('.canvas canvas')).toBeVisible();
  await b('Objekte').click();
  await p.locator('.entry .line').first().click();
  await e(p.locator('.model [role=status]')).toHaveText('3D · Arbeitslicht');
  await e(b('Speichern')).toBeDisabled();
  assert.deepEqual(errors, []);
  assert.deepEqual(await transaction(state), initial);
  console.log('Model and regular object in isolated view, mobile, unchanged scene and release');
} catch (err) {
  console.log((await p.locator('body').innerText()).slice(0, 440));
  await shot('Diagnose');
  throw err;
} finally {
  await close();
  await browser.close();
  await db.end();
}
