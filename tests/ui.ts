import type { Page } from '@playwright/test';

export async function setLanguage(page: Page, language: 'zh' | 'en') {
  const previous = await page.locator('nav [aria-current="page"]').getAttribute('id');
  await page.locator('#tab-settings').click();
  await page.locator('#language').selectOption(language);
  if (previous) await page.locator(`#${previous}`).click();
}

export async function openEditor(page: Page) {
  await page.locator('#tab-library').click();
  if (!await page.locator('#score-editor').isVisible()) await page.locator('#add-score').click();
}
