import { test, expect } from '@playwright/test';
import { setLanguage, openEditor } from './ui';

test('leaving performance clears held input before returning to play', async ({ page }) => {
  await page.goto('/');
  const key = page.locator('[data-note="A"]');
  await page.keyboard.down('a');
  await expect(key).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#tab-library').click();
  await page.locator('#tab-perform').click();
  await expect(key).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.up('a');
  await page.keyboard.down('a');
  await expect(key).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.up('a');
});

test('three entries keep performance focused and preserve the score draft across views', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#tab-perform')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#instrument')).toBeVisible();
  await expect(page.locator('#library')).toBeHidden();
  await expect(page.locator('#settings')).toBeHidden();
  await expect(page.locator('#score-editor')).toBeHidden();
  await setLanguage(page, 'en');
  await expect(page.locator('nav button')).toHaveText(['Perform', 'Library', 'Settings']);
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page.locator('#library')).toBeVisible();
  await expect(page.locator('#score-editor')).toBeHidden();
  await page.getByRole('button', { name: 'Add a score' }).click();
  await page.getByLabel('Song title', { exact: true }).fill('Draft');
  await page.getByLabel('Score text', { exact: true }).fill('/S D/');
  await page.locator('#tab-settings').click();
  await expect(page.locator('#language')).toBeVisible();
  await expect(page.locator('#preferred-rate')).toBeVisible();
  await expect(page.locator('#bass-tolerance')).toHaveCount(0);
  await page.locator('#tab-library').click();
  await expect(page.getByLabel('Song title', { exact: true })).toHaveValue('Draft');
  await expect(page.getByLabel('Score text', { exact: true })).toHaveValue('/S D/');
  await page.locator('#library-heading').click();
  await page.keyboard.press('a');
  await expect(page.locator('[data-note="A"]')).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Preview score', exact: true }).click();
  await page.getByRole('button', { name: 'Auto play' }).click();
  await expect(page.locator('#tab-perform')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#playback')).toBeVisible();
  await page.locator('#tab-library').click();
  await page.locator('#tab-perform').click();
  await expect(page.locator('#playback-phase')).toContainText('Paused');
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.locator('#playback-phase')).toHaveText('Playing');
});

test('saving failure remains visible in every view', async ({ page }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('Blocked'); }; });
  await page.goto('/');
  await setLanguage(page, 'en');
  await openEditor(page);
  await page.getByLabel('Song title', { exact: true }).fill('Unsaved');
  await page.getByLabel('Score text', { exact: true }).fill('/S/');
  await page.getByRole('button', { name: 'Preview score', exact: true }).click();
  await page.getByRole('button', { name: 'Save to library', exact: true }).click();
  for (const view of ['perform', 'settings', 'library']) {
    await page.locator(`#tab-${view}`).click();
    await expect(page.locator('#save-status')).toBeVisible();
    await expect(page.locator('#save-status')).toContainText('Not saved');
  }
});
