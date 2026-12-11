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

test('edit rebuilds source-derived groups and timing, preserves identity, rejects stale edits and deletes', () => {
  const storage = memory();
  const data = createLocalData(storage, 'en');
  data.applySave(data.previewSave({ title: 'Original', originalBpm: 60, rawText: '/SD/' }));
  const id = data.snapshot().scores[0].id;
  expect(data.snapshot().scores[0].score.beats[0].groups).toHaveLength(1);
  const staleEdit = data.previewEdit(id, { title: 'Stale', originalBpm: 60, rawText: '/Q/' });
  const staleDelete = data.previewDelete(id);
  const edit = data.previewEdit(id, { title: 'Renamed 歌', originalBpm: 120, rawText: ' S D ' });
  expect(data.applyEdit(edit)).toBe(true);
  expect(data.applyEdit(staleEdit)).toBe(false);
  expect(data.applyDelete(staleDelete)).toBe(false);
  const restored = createLocalData(storage, 'en');
  const entry = restored.snapshot().scores[0];
  expect(entry.id).toBe(id);
  expect(entry.score).toMatchObject({ title: 'Renamed 歌', rawText: ' S D ', originalBpm: 120, duration: 500 });
  expect(entry.score.beats[0].groups).toHaveLength(2);
  expect(entry.score.events.map(event => event.at)).toEqual([0, 250]);
  expect(data.applyEdit(data.previewEdit(id, { title: 'Bad', originalBpm: 60, rawText: '//' }))).toBe(false);
  expect(data.applyEdit(data.previewEdit('builtin', { title: 'Bad', originalBpm: 60, rawText: '/S/' }))).toBe(false);
  expect(data.applyDelete(data.previewDelete('builtin'))).toBe(false);
  expect(data.applyDelete(data.previewDelete(id))).toBe(true);
  expect(createLocalData(storage, 'en').snapshot().scores).toEqual([]);
  expect(data.applyEdit(data.previewEdit(id, { title: 'Gone', originalBpm: 60, rawText: '/S/' }))).toBe(false);
});

test('failed edit and delete writes preserve complete previous storage and usable memory', () => {
  const storage = memory();
  const data = createLocalData(storage, 'en');
  data.applySave(data.previewSave({ title: 'Original', originalBpm: 60, rawText: '/SD/' }));
  const id = data.snapshot().scores[0].id;
  const before = storage.read();
  storage.replace = () => { throw new Error('Quota'); };
  expect(data.applyEdit(data.previewEdit(id, { title: 'Edited', originalBpm: 120, rawText: '/S D/' }))).toBe(true);
  expect(data.snapshot()).toMatchObject({ status: 'unsaved', scores: [{ score: { title: 'Edited', rawText: '/S D/', duration: 500 } }] });
  expect(storage.read()).toBe(before);
  expect(data.applyDelete(data.previewDelete(id))).toBe(true);
  expect(data.snapshot()).toMatchObject({ status: 'unsaved', scores: [] });
  expect(storage.read()).toBe(before);
});

test('retry persists the latest complete memory snapshot only after storage recovers', () => {
  const storage = memory();
  const replace = storage.replace;
  const data = createLocalData(storage, 'en');
  data.applySave(data.previewSave({ title: 'Original', originalBpm: 60, rawText: '/S/' }));
  const before = storage.read();
  storage.replace = () => { throw new Error('Quota'); };
  const id = data.snapshot().scores[0].id;
  data.applyEdit(data.previewEdit(id, { title: 'Memory', originalBpm: 120, rawText: '/SD/' }));
  data.setPreferences({ rate: 0.5, language: 'zh', bassTolerance: true });
  expect(data.retrySave()).toBe(false);
  expect(data.snapshot().status).toBe('unsaved');
  expect(storage.read()).toBe(before);
  expect(JSON.parse(data.exportScores()).scores).toEqual([{ title: 'Memory', originalBpm: 120, rawText: '/SD/' }]);
  storage.replace = replace;
  expect(data.retrySave()).toBe(true);
  expect(createLocalData(storage, 'en').snapshot()).toMatchObject({ status: 'saved', preferences: { rate: 0.5, language: 'zh', bassTolerance: true }, scores: [{ id, score: { title: 'Memory', duration: 500 } }] });
});

test('failed reads and unsafe migrations keep old values through changes and retries', () => {
  for (const raw of ['{', 'null', JSON.stringify({ version: 99 }), JSON.stringify({ version: 1, preferences: { rate: 1, language: 'en', bassTolerance: false }, scores: [{ id: 'bad', title: 'Bad', originalBpm: 60, rawText: '/?/' }] })]) {
    const storage = memory(); storage.replace(raw);
    const data = createLocalData(storage, 'en');
    data.applySave(data.previewSave({ title: 'Session', originalBpm: 60, rawText: '/Q/' }));
    data.setPreferences({ rate: 0.5, language: 'zh', bassTolerance: true });
    expect(data.retrySave()).toBe(false);
    expect(data.snapshot().status).toBe('load-error');
    expect(storage.read()).toBe(raw);
    expect(JSON.parse(data.exportScores()).scores[0].title).toBe('Session');
  }
  const storage = memory(); storage.replace('unreadable original');
  storage.read = () => { throw new Error('Blocked'); };
  const data = createLocalData(storage, 'en');
  data.setPreferences({ rate: 0.5, language: 'en', bassTolerance: false });
  expect(data.retrySave()).toBe(false);
  expect(data.snapshot().status).toBe('load-error');
});
