import { setLanguage, openEditor } from './ui';
import { test, expect } from '@playwright/test';

test('same-name saves require copy confirmation; cancellation keeps the draft and original', async ({ page }) => {
  await page.goto('/');
  await setLanguage(page, 'en');
  await openEditor(page);
  await page.getByLabel('Song title', { exact: true }).fill('Song');
  await page.getByLabel('Score text', { exact: true }).fill('/S/');
  await page.getByRole('button', { name: 'Preview score', exact: true }).click();
  await page.getByRole('button', { name: 'Save to library', exact: true }).click();
  await expect(page.locator('#saved-scores button')).toHaveCount(1);
  for (let attempt = 0; attempt < 2; attempt++) {
    const dialogSeen = page.waitForEvent('dialog');
    page.once('dialog', async dialog => {
      expect(dialog.message()).toContain('Save a separate copy?');
      await dialog.dismiss();
    });
    await page.getByRole('button', { name: 'Save to library', exact: true }).click();
    await dialogSeen;
    await expect(page.locator('#saved-scores button')).toHaveCount(1);
  }
  await page.getByLabel('Song title', { exact: true }).fill('  Song  ');
  await page.getByLabel('Score text', { exact: true }).fill('/Q/');
  await page.getByRole('button', { name: 'Preview score', exact: true }).click();
  await setLanguage(page, 'zh');
  page.once('dialog', async dialog => {
    expect(dialog.message()).toContain('是否另存副本');
    await dialog.accept();
  });
  await page.getByRole('button', { name: '保存到曲库', exact: true }).click();
  await expect(page.locator('#saved-scores button')).toHaveCount(2);
  await page.reload();
  await page.locator('#tab-library').click();
  await expect(page.locator('#saved-scores button')).toHaveCount(2);
  await page.locator('#saved-scores button').first().click();
  await expect(page.locator('#score-text')).toHaveValue('/S/');
  await page.locator('#saved-scores button').last().click();
  await expect(page.locator('#score-text')).toHaveValue('/Q/');
});

test('save, reload and select same-name scores with restored preferences', async ({ page }) => {
  await page.goto('/');
  await setLanguage(page, 'en');
  await openEditor(page);
  await page.getByLabel('Song title', { exact: true }).fill('My song');
  await page.getByLabel('Original BPM', { exact: true }).fill('120');
  await page.getByLabel('Score text', { exact: true }).fill(' sd ');
  await page.getByRole('button', { name: 'Preview score', exact: true }).click();
  await page.getByRole('button', { name: 'Save to library', exact: true }).click();
  await expect(page.locator('#save-status')).toHaveText('Saved in this browser');
  await page.getByLabel('Score text', { exact: true }).fill('/Q/');
  await page.getByRole('button', { name: 'Preview score', exact: true }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Save to library', exact: true }).click();
  await page.locator('#tab-settings').click();
  await page.locator('#preferred-rate').fill('55');
  await setLanguage(page, 'zh');
  await page.reload();
  await expect(page.locator('#language')).toHaveValue('zh');
  await expect(page.locator('#preferred-rate')).toHaveValue('55');
  await expect(page.locator('#bass-tolerance')).toHaveCount(0);
  await page.locator('#tab-library').click();
  const songs = page.locator('#saved-scores button');
  await expect(songs).toHaveCount(2);
  await songs.first().click();
  await expect(page.locator('#score-title')).toHaveValue('My song');
  await expect(page.locator('#score-bpm')).toHaveValue('120');
  await expect(page.locator('#score-text')).toHaveValue(' sd ');
  await page.getByRole('button', { name: '确认并试听' }).click();
  await expect(page.locator('#playback-phase')).toHaveText('正在试听');
  await expect(page.locator('#rate-value')).toHaveText('55%');
  await page.locator('#playback-rate').fill('75');
  await expect(page.locator('#preferred-rate')).toHaveValue('75');
  await page.locator('#tab-library').click();
  await songs.last().click();
  await expect(page.locator('#score-text')).toHaveValue('/Q/');
  await page.reload();
  await expect(page.locator('#preferred-rate')).toHaveValue('75');
});

test('failed writes keep scores available with bilingual unsaved feedback', async ({ page }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('Quota exceeded', 'QuotaExceededError'); }; });
  await page.goto('/');
  await setLanguage(page, 'en');
  await openEditor(page);
  await page.getByLabel('Song title', { exact: true }).fill('Memory song');
  await page.getByLabel('Score text', { exact: true }).fill('/S/');
  await page.getByRole('button', { name: 'Preview score', exact: true }).click();
  await page.getByRole('button', { name: 'Save to library', exact: true }).click();
  await expect(page.locator('#save-status')).toContainText('Not saved');
  await expect(page.locator('#saved-scores button')).toHaveText(/Memory song/);
  await setLanguage(page, 'zh');
  await expect(page.locator('#save-status')).toContainText('尚未保存');
  await page.reload();
  await expect(page.locator('#saved-scores button')).toHaveCount(0);
});

test('first visit follows preferred Chinese language and read failure does not claim a successful save', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'zh-TW' });
  const page = await context.newPage();
  await page.addInitScript(() => { Storage.prototype.getItem = () => { throw new DOMException('Blocked', 'SecurityError'); }; });
  await page.goto('/');
  await expect(page.locator('#language')).toHaveValue('zh');
  await expect(page.locator('#save-status')).toContainText('载入失败');
  await setLanguage(page, 'en');
  await expect(page.locator('#save-status')).toContainText('Loading failed');
  await context.close();
});
