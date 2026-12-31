import { chromium, expect } from '@playwright/test';
import type { Draft } from '../src/lib/content.ts';
import sharp from 'sharp';
import assert from 'node:assert/strict';

export async function browserWorkflow(
  origin: string,
  email: string,
  password: string,
  draft: Draft,
  restart: () => Promise<void>
) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.setDefaultTimeout(30000);
  const errors: string[] = [];
  page.on('pageerror', (err) => {
    errors.push(err.message);
    console.error(err.message);
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const input = (name: string) => page.getByLabel(name, { exact: true });
  const capture = async (name: string) => {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: '.local/test/' + name + '.png' });
  };
  try {
    await page.goto(origin + '/login');
    await input('E-Mail-Adresse').fill(email);
    await input('Passwort').fill(password);
    await button('Anmelden').click();
    await page.getByText(draft.title.de, { exact: true }).click();
    await page.waitForSelector('.ps-comparison.enhanced');
    await capture('desktop');
    await button('Vorschau').click();
    const slider = page.locator('.ps-comparison input');
    await slider.focus();
    await slider.press('ArrowRight');
    await expect(slider).toHaveValue('51');
    await button('Mobil').click();
    await button('Dunkel').click();
    await expect(page.locator('article.mobile')).toHaveAttribute('data-ps-theme', 'dark');
    await button('Desktop').click();
    await button('Hell').click();
    await button('Bearbeiten').click();
    await page.setViewportSize({ width: 390, height: 844 });
    await capture('narrow');
    await button('Eigenschaften').click();
    await capture('narrow-form');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByText('Alle Blogbeiträge').click();
    await button('Neuer Beitrag').click();
    await input('Titel').fill('Neuer Entwurf');
    await expect(input('Slug')).toHaveValue('neuer-entwurf');
    await input('Slug').fill('manueller-weg');
    await button('EN').click();
    await input('Titel').fill('New draft');
    await expect(input('Slug')).toHaveValue('new-draft');
    await button('DE').click();
    await expect(input('Titel')).toHaveValue('Neuer Entwurf');
    await button('Lokal veröffentlichen').click();
    await expect(page.getByRole('alert')).toContainText('Beschreibung fehlt');
    await expect(input('Beschreibung')).toHaveAttribute('aria-invalid', 'true');
    await input('Beschreibung').fill('Meine Beschreibung');
    await input('Titelbild hochladen').setInputFiles({
      name: 'invalid.png',
      mimeType: 'image/png',
      buffer: Buffer.from('not an image')
    });
    await expect(page.getByRole('alert')).toContainText('Ungültiges Bild');
    await input('Titelbild für beide Sprachen').check();
    await input('Titelbild hochladen').setInputFiles({
      name: 'test.png',
      mimeType: 'image/png',
      buffer: await sharp({ create: { width: 480, height: 240, channels: 3, background: '#078785' } })
        .png()
        .toBuffer()
    });
    await expect(input('Titelbild auswählen')).not.toHaveValue('');
    const add = async (name: string) => {
      await button('Section hinzufügen').click();
      await button(name).click();
    };
    await add('Rich Text');
    await input('Überschrift').fill('Eine Überschrift');
    await input('Absatz 1').fill('Absatz eins');
    await button('Absatz hinzufügen').click();
    await input('Absatz 1').press('Control+End');
    await page.keyboard.insertText('Absatz zwei');
    await page.getByText('Absätze und Listen anordnen').click();
    await page.getByRole('button', { name: 'Absatz nach oben' }).last().click();
    await expect(input('Absatz 1').locator('p').first()).toHaveText('Absatz zwei');
    await page.getByText('Hervorheben').filter({ visible: true }).first().click();
    await add('Bild');
    await input('Bildunterschrift').fill('Bildtext');
    await input('Alt-Text').fill('Foto');
    await add('Bild und Text');
    await page.setViewportSize({ width: 1800, height: 1000 });
    const mediaImage = page.locator('.preview-row.current .ps-media-text img');
    await mediaImage.scrollIntoViewIfNeeded();
    await expect.poll(() => mediaImage.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(480);
    const width = await mediaImage.evaluate((img) => img.getBoundingClientRect().width);
    console.log('MediaText rendered width at 1800px', width);
    assert.ok(width > 300, 'MediaText needs space for the uploaded image');
    await button('Vorschau').click();
    await expect(page.locator('.ps-media-text img')).toBeVisible();
    await capture('media-text');
    await button('Bearbeiten').click();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('combobox', { name: 'Bildposition' }).selectOption('right');
    await input('Absatz 1').fill('Neben dem Bild');
    await add('Bildvergleich');
    await page.getByLabel('Beschriftung').first().fill('Hell');
    await button('Duplizieren').click();
    await button('Nach oben').press('Enter');
    await expect(page.locator('.tree-row.active .number')).toHaveText('4');
    page.once('dialog', (dialog) => dialog.accept());
    await button('Entfernen').click();
    await add('Überschrift');
    await button('JSON').click();
    const code = input('Section als JSON');
    const original = JSON.parse(await code.inputValue());
    await code.fill(JSON.stringify({ ...original, layout: 'wrong' }));
    await button('JSON übernehmen').click();
    await expect(page.getByRole('alert')).toContainText('layout');
    await button('Zurücksetzen').click();
    assert.deepEqual(JSON.parse(await code.inputValue()), original);
    await code.fill(JSON.stringify({ ...original, customNote: 'Unbekannt' }));
    await button('JSON übernehmen').click();
    await button('Inhalt').click();
    if (!(await input('Titel der Section').isVisible()))
      await button('Titel getrennt bearbeiten').click();
    await input('Titel der Section').fill('Sonstiges');
    await button('JSON').click();
    await expect(code).toHaveValue(/Unbekannt/);
    const downloaded = page.waitForEvent('download');
    await button('JSON exportieren').click();
    const file = await downloaded;
    const exported = JSON.parse(
      await (await import('node:fs/promises')).readFile(await file.path(), 'utf8')
    );
    assert.equal(exported.sections[4].customNote, 'Unbekannt');
    assert.equal(new Set(exported.sections.map((s: { id: string }) => s.id)).size, 5);
    await button('Speichern').click();
    await expect(page.locator('.feedback')).toHaveText('Alle Änderungen gespeichert');
    const savedUrl = page.url();
    console.log('Gespeicherte URL', savedUrl);
    await restart();
    await page.reload();
    assert.equal(page.url(), savedUrl);
    await expect(page.locator('.entry')).toHaveText('Neuer Entwurf');
    await expect(page.locator('.tree-row')).toHaveCount(5);
    await button('Beitragsdaten').click();
    await expect(input('Slug')).toHaveValue('manueller-weg');
    await button('Aus Titel generieren').click();
    await expect(input('Slug')).toHaveValue('neuer-entwurf');
    await input('Slug').fill('manueller-weg');
    await button('EN').click();
    await expect(page.locator('.entry')).toHaveText('New draft');
    await page.getByText('Alle Blogbeiträge').click();
    await button('Abmelden').click();
    await page.waitForURL(origin + '/login');
    await page.goto(origin + '/editor/' + draft.id);
    await expect(page).toHaveURL(origin + '/login');
    assert.deepEqual(errors, []);
    console.log('Browserworkflow mit Neustart erfolgreich.');
  } catch (error) {
    await capture('failure').catch(() => {});
    throw error;
  } finally {
    await browser.close();
  }
}

export async function publishInBrowser(origin: string, email: string, password: string, draft: Draft) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.setDefaultTimeout(30000);
  try {
    await page.goto(origin + '/login');
    await page.getByLabel('E-Mail-Adresse').fill(email);
    await page.getByLabel('Passwort').fill(password);
    await page.getByRole('button', { name: 'Anmelden' }).click();
    await page.getByText(draft.title.de, { exact: true }).click();
    await page.waitForSelector('.ps-comparison.enhanced');
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    await page.mouse.move(1, 1);
    await page.screenshot({ path: '.local/test/pilot.png' });
    await page.locator('.hit').first().click();
    await expect(page.locator('.tree-row.active .number')).toHaveText('1');
    await page.locator('.tree-row').last().click();
    await expect(page.locator('.preview-row.current')).toHaveAttribute(
      'data-id',
      draft.sections.at(-1)!.id
    );
    await page.getByRole('button', { name: 'Prüfen', exact: true }).click();
    await page.waitForURL(/\/preview\//);
    await expect(page.getByRole('heading', { name: 'Freigabe prüfen' })).toBeVisible();
    assert.equal(
      (await fetch(page.url(), { headers: { Authorization: 'Bearer ' + process.env.DELIVERY_KEY } }))
        .status,
      401
    );
    await page.getByRole('button', { name: 'Diesen Stand veröffentlichen' }).click();
    await page.waitForURL(origin + '/');
    await expect(page.locator('.badge')).toHaveText('Veröffentlicht');
  } finally {
    await browser.close();
  }
}
