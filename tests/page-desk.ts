import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { owner } from './browser-owner.ts';
import { db } from '../src/lib/server/db.ts';
const browser = await chromium.launch();
try {
  const { page, close } = await owner(browser);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto('/seiten');
    const title = page.locator('.inspector [data-field="title"] input');
    await expect(title).not.toHaveValue('', { timeout: 15000 });
    await expect(page.locator('.nodes button')).toHaveCount(26);
    const save = page.getByRole('button', { name: 'Speichern', exact: true });
    await expect(save).toBeDisabled();
    const hidden = page.getByLabel('Vorschaubild beim Teilen ausblenden');
    await hidden.locator('xpath=ancestor::details').locator('summary').first().click();
    await hidden.check();
    await expect(save).toBeEnabled();
    await hidden.uncheck();
    await expect(save).toBeDisabled();
    const old = await title.inputValue();
    await title.fill('Änderung');
    await page.getByText('EN', { exact: true }).click();
    assert.notEqual(await title.inputValue(), 'Änderung');
    await page.getByText('DE', { exact: true }).click();
    await expect(title).toHaveValue('Änderung');
    page.once('dialog', (d) => d.dismiss());
    await page.locator('.nodes button').first().click();
    await expect(title).toHaveValue('Änderung');
    await title.fill(old);
    await expect(save).toBeDisabled();
    await page.getByRole('link', { name: 'Navigation', exact: true }).click();
    await expect(page.locator('article > div')).toHaveCount(5, { timeout: 20000 });
    await expect(page.getByRole('button', { name: 'Speichern', exact: true })).toBeDisabled();
    await page.getByText('Footer', { exact: true }).click();
    await expect(page.locator('article > div')).toHaveCount(4, { timeout: 20000 });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Baum', exact: true }).click();
    await page.getByRole('button', { name: 'Hauptmenü', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('article > div')).toHaveCount(5, { timeout: 20000 });
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
    assert.deepEqual(errors, []);
    console.log('PASS desktop tree, language switch, dirty navigation and mobile menu keyboard');
  } catch (e) {
    console.error(
      errors,
      await page.title(),
      page.url(),
      await page.locator('[role=status],[role=alert]').allTextContents()
    );
    throw e;
  } finally {
    await close();
  }
} finally {
  await browser.close();
  await db.end();
}
