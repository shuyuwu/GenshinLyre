import { test, expect } from '@playwright/test';
import { createLocalData, type SnapshotStorage } from '../src/local-data';
import { setLanguage } from './ui';

const song = { title: 'Song', originalBpm: 120, rawText: ' s d ' };
const json = (scores = [song], version = 1) => JSON.stringify({ version, scores });
function memory(): SnapshotStorage {
  let raw: string | null = null;
  return { read: () => raw, replace: next => { raw = next; } };
}

test('versioned single and batch exports round trip only source fields, with fresh copy identities', () => {
  const storage = memory(); const data = createLocalData(storage, 'en');
  expect(data.applyImport(data.previewImport(json()))).toBe(true);
  const id = data.snapshot().scores[0].id;
  expect(JSON.parse(data.exportScores([id]))).toEqual({ version: 1, scores: [song] });
  expect(JSON.parse(data.exportScores(['builtin']))).toEqual({ version: 1, scores: [] });
  expect(data.applyImport(data.previewImport(data.exportScores()))).toBe(true);
  expect(new Set(data.snapshot().scores.map(entry => entry.id)).size).toBe(2);
  const copy = createLocalData(memory(), 'en');
  expect(copy.applyImport(copy.previewImport(data.exportScores()))).toBe(true);
  expect(copy.snapshot().scores).toHaveLength(2);
  const restored = createLocalData(storage, 'en');
  expect(restored.snapshot().scores.map(entry => entry.score.rawText)).toEqual([' s d ', ' s d ']);
  expect(restored.snapshot().scores[0].score.events.map(event => event.at)).toEqual([0, 250]);
});

test('batch replacement is explicit, revalidated and atomic, rejecting stale and conflicting choices', () => {
  const storage = memory(); const data = createLocalData(storage, 'en');
  data.applyImport(data.previewImport(json())); const id = data.snapshot().scores[0].id;
  const changed = { ...song, originalBpm: 60, rawText: '/Q/' };
  const preview = data.previewImport(json([changed]));
  expect(preview.entries[0].candidates).toEqual([id]);
  expect(data.applyImport(preview, [{ index: 0, replaceId: id }])).toBe(true);
  expect(data.snapshot().scores).toHaveLength(1);
  expect(data.snapshot().scores[0]).toMatchObject({ id, score: changed });
  expect(data.applyImport(preview)).toBe(false);
  const before = storage.read();
  for (const raw of ['{', json([song], 99), json([song, { ...song, rawText: '/(SS)/' }]), json([{ ...song, originalBpm: 301 }]), JSON.stringify({ version: 1, scores: [{ ...song, originalBpm: '60' }] })]) {
    const invalid = data.previewImport(raw);
    expect(invalid.raw).toBe(raw);
    expect(data.applyImport({ ...invalid, entries: preview.entries })).toBe(false);
    expect(storage.read()).toBe(before);
  }
  expect(data.applyImport(data.previewImport(json([song, song])), [{ index: 0, replaceId: id }, { index: 1, replaceId: id }])).toBe(false);
  expect(storage.read()).toBe(before);
  storage.replace = () => { throw new Error('Quota'); };
  expect(data.applyImport(data.previewImport(json([song, changed])))).toBe(true);
  expect(data.snapshot()).toMatchObject({ status: 'unsaved' });
  expect(data.snapshot().scores).toHaveLength(3);
  expect(storage.read()).toBe(before);
  expect(JSON.parse(data.exportScores()).scores).toHaveLength(3);
});

test('UI downloads, previews files, keeps copies, replaces explicitly, reloads and practices', async ({ page }) => {
  await page.goto('/'); await setLanguage(page, 'en'); await page.locator('#tab-library').click();
  await page.locator('#backup-json').fill(json()); await page.locator('#preview-import').click();
  await expect(page.locator('#import-preview')).toContainText('/S D/');
  await page.locator('#apply-import').click();
  const downloadEvent = page.waitForEvent('download'); await page.locator('#export-scores').click();
  const download = await downloadEvent; const path = await download.path(); if (!path) throw new Error('Missing download');
  await page.locator('#backup-file').setInputFiles(path);
  // The file is the actual exported, formatted backup.
  await expect(page.locator('#backup-json')).toHaveValue(/"version": 1/);
  await page.locator('#preview-import').click();
  await expect(page.getByLabel('Import action 1', { exact: true })).toHaveValue('');
  await page.locator('#apply-import').click(); await expect(page.locator('#saved-scores button')).toHaveCount(2);
  await page.locator('#export-selection').selectOption({ index: 1 });
  await page.locator('#backup-json').fill(json([{ ...song, rawText: '/Q/', originalBpm: 60 }]));
  await page.locator('#preview-import').click();
  await page.getByLabel('Import action 1', { exact: true }).selectOption({ index: 1 });
  await page.locator('#apply-import').click(); await expect(page.locator('#saved-scores button')).toHaveCount(2);
  await page.reload(); await page.locator('#tab-library').click(); await page.locator('#saved-scores button').first().click();
  await expect(page.locator('#score-text')).toHaveValue('/Q/');
  await page.getByRole('button', { name: 'Start waiting practice', exact: true }).click();
  await expect(page.locator('#playback-phase')).toHaveText('Waiting practice');
  await page.keyboard.press('q'); await expect(page.locator('#playback-phase')).toHaveText('Practice complete');
});

test('UI retains invalid JSON, localizes errors and rejects stale previews', async ({ page }) => {
  await page.goto('/'); await setLanguage(page, 'en'); await page.locator('#tab-library').click();
  const raw = json([song, { ...song, rawText: '/(SS)/', originalBpm: 19 }]);
  await page.locator('#backup-json').fill(raw); await page.locator('#preview-import').click();
  await expect(page.locator('#apply-import')).toBeDisabled(); await expect(page.locator('#import-preview')).toContainText('Duplicate key');
  await setLanguage(page, 'zh'); await expect(page.locator('#import-preview')).toContainText('重复音符键');
  await expect(page.locator('#backup-json')).toHaveValue(raw);
  await page.locator('#backup-json').fill(json()); await page.locator('#preview-import').click();
  await setLanguage(page, 'en'); await page.locator('#apply-import').click();
  await expect(page.locator('#import-preview')).toContainText('Data changed');
  await expect(page.locator('#saved-scores button')).toHaveCount(0);
  await page.locator('#backup-json').fill(json([song], 99)); await page.locator('#preview-import').click();
  await expect(page.locator('#import-preview')).toContainText('Unsupported backup version');
});
