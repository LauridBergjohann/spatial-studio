import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { owner } from './browser-owner.ts';
import { join, isAbsolute } from 'node:path';
import { db, transaction } from '../src/lib/server/db.ts';
import { state, rollback, reindex } from '../src/lib/server/publication.ts';
import { change } from '../src/lib/server/records.ts';
import type { Fields } from '../src/lib/content.ts';
assert.equal(process.env.STUDIO_INSTANCE, 'rehearsal');
const site = process.env.WEBSITE_ORIGIN!;
assert.match(site, /^http:\/\/127\.0\.0\.1:(?!5183)\d+$/);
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
const e = expect.configure({ timeout: 80000 });
const source = async (path = '') =>
  (await (await fetch(site + '/api/pages' + path + '?lang=de')).json()).spatial.scene;
const home = await source(),
  other = await source('/werkstatt');
p.setDefaultTimeout(105000);
const errors: string[] = [];
p.on('pageerror', (x) => {
  errors.push(x.message);
  console.log('Page error', x.message.slice(0, 200));
});
p.on('response', (x) => {
  if (x.status() >= 400) console.log(x.status(), new URL(x.url()).pathname);
});
p.on('console', (x) => {
  if (x.type() === 'error') console.log(x.text().slice(0, 106));
});
const shot = async (name: string) => {
  const dir = process.env.TEST_SHOTS;
  if (dir) {
    assert.ok(isAbsolute(dir));
    await p.screenshot({ path: join(dir, name + '.png') });
  }
};
const b = (name: string) => p.getByRole('button', { name, exact: true });
const click = async (name: string) => b(name).click();
const fill = async (name: string, n: number) => {
  const a = p.getByLabel(name, { exact: true });
  await a.fill(String(n));
  await a.blur();
};
const ready = () => e(p.locator('canvas+span')).toHaveText('11 / 11 Objekte', { timeout: 165000 });
const bus = p.locator('[data-key="california"]');
const old = home.placements.find((x: Fields) => x.id === 'california');
const start = async () => {
  await p.goto('/raeumlich', { waitUntil: 'domcontentloaded' });
  await e(bus).toBeVisible();
};
let original: Fields | undefined;
try {
  const denied = await fetch(process.env.ORIGIN + '/spatial', { redirect: 'manual' });
  assert.equal(denied.status, 401);
  const r = await p.request.get('/spatial');
  assert.equal(r.status(), 200);
  const pack = await r.json();
  original = pack.docs.find((x: Fields) => x.source_key === home.id && x.kind === 'scene');
  assert.ok(original);
  await start();
  await ready();
  const room = p.locator('.view .room');
  await e(room).toHaveText('Raum geladen', { timeout: 165000 });
  await shot('Szene');
  const furnished = await p.locator('canvas').screenshot();
  await click('Raum anzeigen');
  await e(room).toHaveCount(0);
  await e.poll(async () => !(await p.locator('canvas').screenshot()).equals(furnished)).toBe(true);
  await click('Raum anzeigen');
  await e(room).toHaveText('Raum geladen', { timeout: 165000 });
  await e(b('Speichern')).toBeDisabled();
  await e(p.locator('.tree [data-key]')).toHaveCount(11);
  console.log('Room and surface visible, grid toggle leaves scene untouched');
  const canvas = p.locator('canvas'),
    rect = (await canvas.boundingBox())!;
  const cam = home.camera,
    aspect = rect.width / rect.height;
  const camera = new PerspectiveCamera(
    (Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.max(1, cam.minAspect / aspect)) * 360) /
      Math.PI,
    aspect,
    0.001,
    1000
  );
  camera.position.fromArray(cam.position);
  camera.lookAt(new Vector3().fromArray(cam.target));
  camera.updateMatrixWorld();
  const at = new Vector3().fromArray(old.position).project(camera);
  for (const offset of [0, -0.023, 0.022, -0.05, -0.08, 0.04]) {
    await canvas.click({
      position: { x: (rect.width * (1 + at.x)) / 2, y: rect.height * ((1 - at.y) / 2 + offset) }
    });
    if ((await bus.getAttribute('aria-pressed')) === 'true') break;
  }
  await e(bus).toHaveAttribute('aria-pressed', 'true');
  console.log('Mesh pick', at.x, at.y);
  await shot('Platzierung');
  await e(p).toHaveURL(/placement=california/);
  const centerX = rect.x + (rect.width * (1 + at.x)) / 2,
    centerY = rect.y + (rect.height * (1 - at.y)) / 2;
  const drag = async (name: string) => {
    const fields = p.locator('.props input[type=number]');
    const values = () =>
      fields.evaluateAll((inputs) => inputs.map((el) => (el as HTMLInputElement).value).join(','));
    const before = await values();
    await click(name);
    await e(b(name)).toHaveAttribute('aria-pressed', 'true');
    await p.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    );
    await shot(name);
    let handle = false;
    for (const dy of [0, 6, -6, 14, -14, 22, -22]) {
      for (const dx of [18, 9, -9, 27, -18, 34, 2, 43]) {
        const x = centerX + dx,
          y = centerY + dy;
        await p.mouse.move(x, y);
        const axis = await canvas.getAttribute('data-axis');
        if (!axis) continue;
        await p.mouse.down();
        await p.mouse.move(x + 12, y - 11, { steps: 3 });
        await p.mouse.up();
        if (before !== (await values())) {
          handle = true;
          break;
        }
      }
      if (handle) break;
    }
    assert(handle, name + ' did not change placement');
    await e(b('Speichern')).toBeEnabled();
    await click('Rückgängig');
    await e.poll(values).toBe(before);
    await e(b('Speichern')).toBeDisabled();
    console.log(name, 'changed numeric pose, undone in one step');
  };
  await drag('Verschieben');
  await drag('Drehen');
  await drag('Skalieren');
  await p.reload({ waitUntil: 'domcontentloaded' });
  await ready();
  await e(bus).toHaveAttribute('aria-pressed', 'true');
  await e(b('Skalieren')).toHaveAttribute('aria-pressed', 'true');
  await fill('Position X', old.position[0] - 0.042);
  await click('Hochformat');
  if (await b('Hochformat anpassen').count()) await click('Hochformat anpassen');
  await fill('Hochformat X', 0.315);
  await shot('Platzierung-Hochformat');
  await click('Desktop');
  await click('Kamera');
  await p.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await p.mouse.down();
  await p.mouse.move(rect.x + rect.width / 2 + 21, rect.y + rect.height / 2 - 9, { steps: 5 });
  await p.mouse.up();
  await click('Aktuelle Ansicht übernehmen');
  const moved = await p.getByLabel('Kameraposition X').inputValue();
  assert.notEqual(Number(moved), cam.position[0]);
  await shot('Kamera');
  await click('Speichern');
  await e(p.locator('.commands')).toContainText('Gespeichert');
  await start();
  await click('Kamera');
  await e(p.getByLabel('Kameraposition X')).toHaveValue(moved);
  await bus.click();
  await e(p.getByLabel('Position X', { exact: true })).toHaveValue(String(old.position[0] - 0.042));
  await click('Objekt bearbeiten');
  await e(p.locator('.props .note')).toContainText('Werkstatt');
  await click('Nur diese Platzierung ändern');
  await click('Duplizieren');
  await e(p.locator('.tree [data-key]')).toHaveCount(12);
  await click('Ausblenden');
  await click('Einblenden');
  await click('Entfernen');
  await e(p.locator('.tree [data-key]')).toHaveCount(11);
  await e(b('Freigeben')).toBeEnabled();
  await click('Freigeben');
  await click('Prüfen');
  await e(b('Jetzt aktivieren')).toBeEnabled({ timeout: 150000 });
  await shot('Freigabe');
  assert.deepEqual(await source(), home);
  await click('Jetzt aktivieren');
  await e(p.locator('dialog[open]')).toHaveCount(0, { timeout: 150000 });
  await e(b('Freigeben')).toBeEnabled();
  const changed = await source();
  assert.deepEqual(await source('/werkstatt'), other);
  const updated = changed.placements.find((v: Fields) => v.id === 'california');
  assert.equal(updated.position[0], old.position[0] - 0.042);
  assert.equal(updated.portrait.position[0], 0.315);
  assert.equal(changed.camera.position[0], Number(moved));
  await click('Ausprobieren');
  await p.evaluate(() => {
    const canvas = document.querySelector('canvas')!;
    new MutationObserver(() => {
      if (Number(canvas.dataset.journey) > 0) canvas.dataset.observed = 'yes';
    }).observe(canvas, { attributes: true, attributeFilter: ['data-journey'] });
  });
  await p
    .locator('.center button')
    .filter({ hasText: /scene → .*Werkstatt/ })
    .first()
    .click();
  await e(p.locator('.tree [data-key]')).toHaveCount(4);
  await e(canvas).toHaveAttribute('data-observed', 'yes');
  await e(p.locator('canvas+span')).toHaveText('4 / 4 Objekte');
  await e(room).toHaveText('Raum geladen', { timeout: 165000 });
  await shot('Werkstatt');
  await click('← Zurück');
  await ready();
  await e(bus).toBeVisible();
  await p.setViewportSize({ width: 390, height: 844 });
  await click('Gliederung');
  await bus.click();
  await e(p.getByLabel('Position X', { exact: true })).toBeVisible();
  assert.deepEqual(errors, []);
  console.log(
    'Real mesh selection, orbit, portrait, duplication, mobile, shared context, candidate and publication passed'
  );
} finally {
  await close();
  await browser.close();
  await transaction(async (c) => {
    const active = await state(c);
    if (active.release_id !== initial.release_id)
      await rollback(c, initial.release_id, active.generation);
    if (original) {
      const item = (await c.query('select * from content_items where id=$1', [original.id])).rows[0];
      if (item.version !== original.version) await reindex(c, await change(c, item, original.draft));
    }
  });
  await db.end();
}
