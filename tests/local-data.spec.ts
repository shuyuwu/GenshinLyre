import { test, expect } from '@playwright/test';
import { createLocalData, type SnapshotStorage } from '../src/local-data';

function memory(): SnapshotStorage {
  let value: string | null = null;
  return { read: () => value, replace: next => { value = next; } };
}

test('browser language is a default; manual language, every speed step and bass tolerance survive reload', () => {
  expect(createLocalData(memory(), 'zh-HK').snapshot().preferences.language).toBe('zh');
  expect(createLocalData(memory(), 'ja').snapshot().preferences).toEqual({ language: 'en', rate: 1, bassTolerance: false });
  const storage = memory();
  const data = createLocalData(storage, 'en');
  for (let percent = 25; percent <= 150; percent += 5) {
    data.setPreferences({ rate: percent / 100, bassTolerance: true, language: 'zh' });
    expect(createLocalData(storage, 'en').snapshot().preferences).toEqual({ rate: percent / 100, bassTolerance: true, language: 'zh' });
  }
});

test('save valid same-name copies and reload original sources with stable identities', () => {
  const storage = memory();
  const data = createLocalData(storage, 'zh-TW');
  const first = data.previewSave({ title: ' Song ', originalBpm: 60, rawText: ' sd ' });
  expect(first.ok).toBe(true);
  if (!first.ok) throw new Error('Expected valid preview');
  expect(data.applySave(first)).toBe(true);
  const second = data.previewSave({ title: 'Song', originalBpm: 120, rawText: '/Q/' });
  if (!second.ok) throw new Error('Expected valid preview');
  expect(second.duplicateTitle).toBe(true);
  expect(data.applySave(second)).toBe(false);
  expect(data.applySave(second, true)).toBe(true);
  const reloaded = createLocalData(storage, 'en').snapshot();
  expect(reloaded.scores.map(entry => entry.score.title)).toEqual(['Song', 'Song']);
  expect(new Set(reloaded.scores.map(entry => entry.id)).size).toBe(2);
  expect(reloaded.scores.map(entry => entry.id)).toEqual(data.snapshot().scores.map(entry => entry.id));
  expect(reloaded.scores[0].score).toMatchObject({ rawText: ' sd ', originalBpm: 60, normalizedText: '/SD/', duration: 1000 });
  expect(reloaded.scores[0].score.events.map(event => event.at)).toEqual([0, 500]);
  expect(reloaded.status).toBe('saved');
});

test('invalid or stale previews never enter the library', () => {
  const data = createLocalData(memory(), 'en');
  expect(data.applySave(data.previewSave({ title: 'Invalid', originalBpm: 60, rawText: '//' }))).toBe(false);
  const preview = data.previewSave({ title: 'Song', originalBpm: 60, rawText: '/S/' });
  data.setPreferences({ rate: 0.5, language: 'en', bassTolerance: false });
  expect(data.applySave(preview)).toBe(false);
  expect(data.snapshot().scores).toEqual([]);
});

test('failed atomic writes retain in-memory data and the previous complete persisted snapshot', () => {
  const storage = memory();
  const data = createLocalData(storage, 'en');
  data.setPreferences({ rate: 0.5, language: 'zh', bassTolerance: true });
  storage.replace = () => { throw new Error('Quota exceeded'); };
  data.applySave(data.previewSave({ title: 'Unsaved', originalBpm: 60, rawText: '/S/' }));
  expect(data.snapshot()).toMatchObject({ status: 'unsaved', scores: [{ score: { title: 'Unsaved' } }] });
  const restored = createLocalData(storage, 'en').snapshot();
  expect(restored.scores).toEqual([]);
  expect(restored.preferences).toEqual({ rate: 0.5, language: 'zh', bassTolerance: true });
});

test('load regenerates timelines from source and never overwrites damaged or unknown snapshots', () => {
  const stored = { version: 1, preferences: { rate: 1, language: 'en', bassTolerance: false }, scores: [{ id: 'stable', title: 'Source', originalBpm: 120, rawText: '/SD/', events: [{ at: 9999 }], normalizedText: '/Q/' }] };
  const data = createLocalData({ read: () => JSON.stringify(stored), replace: () => {} }, 'en');
  expect(data.snapshot().scores[0].score.events.map(event => event.at)).toEqual([0, 250]);
  for (const raw of ['{', JSON.stringify({ ...stored, version: 99 }), JSON.stringify({ ...stored, scores: [...stored.scores, ...stored.scores] })]) {
    const storage = memory(); storage.replace(raw);
    const broken = createLocalData(storage, 'en');
    broken.setPreferences({ rate: 1.5, language: 'zh', bassTolerance: true });
    expect(broken.snapshot().status).toBe('load-error');
    expect(storage.read()).toBe(raw);
  }
});
