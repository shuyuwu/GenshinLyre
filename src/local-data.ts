import { prepareScore, type ScoreInput, type ValidScore } from './score';

export type Language = 'zh' | 'en';
export type Preferences = Readonly<{ rate: number; bassTolerance: boolean; language: Language }>;
export interface SnapshotStorage {
  read(): string | null;
  /** Replace the whole snapshot atomically, or throw without changing it. */
  replace(value: string): void;
}
export type SavedScore = Readonly<{ id: string; kind: 'custom'; score: ValidScore }>;
type StoredSnapshot = { version: 1; scores: { id: string; title: string; originalBpm: number; rawText: string }[]; preferences: Preferences };
export type SavePreview = ReturnType<typeof prepareScore> & { revision: number; duplicateTitle: boolean };
export type EditPreview = SavePreview & { id: string };
export type DeletePreview = Readonly<{ id: string; revision: number }>;
export type DataSnapshot = Readonly<{ scores: readonly SavedScore[]; preferences: Preferences; status: 'idle' | 'saved' | 'unsaved' | 'load-error'; revision: number }>;

export function createLocalData(storage: SnapshotStorage, browserLanguage: string) {
  let scores: readonly SavedScore[] = Object.freeze([]);
  let preferences: Preferences = Object.freeze({ rate: 1, bassTolerance: false, language: browserLanguage.toLowerCase().startsWith('zh') ? 'zh' : 'en' });
  let status: 'idle' | 'saved' | 'unsaved' | 'load-error' = 'idle';
  let revision = 0;
  const snapshot = (): DataSnapshot => Object.freeze({ scores, preferences, status, revision });
  const save = () => {
    if (status === 'load-error') return;
    const value: StoredSnapshot = { version: 1, preferences, scores: scores.map(({ id, score }) => ({ id, title: score.title, originalBpm: score.originalBpm, rawText: score.rawText })) };
    try { storage.replace(JSON.stringify(value)); status = 'saved'; }
    catch { status = 'unsaved'; }
  };
  try {
    const raw = storage.read();
    if (raw !== null) {
      const value = JSON.parse(raw);
      if (value.version !== 1 || !Array.isArray(value.scores) || !validPreferences(value.preferences)) throw new Error('Invalid snapshot');
      const ids = new Set<string>();
      const loaded: SavedScore[] = value.scores.map((entry: Record<string, unknown>) => {
        if (!entry || typeof entry.id !== 'string' || !entry.id || ids.has(entry.id) || typeof entry.title !== 'string' || typeof entry.originalBpm !== 'number' || typeof entry.rawText !== 'string') throw new Error('Invalid score');
        ids.add(entry.id);
        const result = prepareScore({ title: entry.title, originalBpm: entry.originalBpm, rawText: entry.rawText });
        if (!result.ok) throw new Error('Invalid score');
        return Object.freeze({ id: entry.id, kind: 'custom', score: result.score });
      });
      scores = Object.freeze(loaded);
      preferences = Object.freeze({ rate: value.preferences.rate, bassTolerance: value.preferences.bassTolerance, language: value.preferences.language });
      status = 'saved';
    }
  } catch { status = 'load-error'; }
  return {
    snapshot,
    previewSave(input: ScoreInput): SavePreview {
      const result = prepareScore(input);
      return { ...result, revision, duplicateTitle: result.ok && scores.some(entry => entry.score.title === result.score.title) };
    },
    applySave(preview: SavePreview, asCopy = false) {
      if (!preview.ok || preview.revision !== revision) return false;
      // Revalidate the source at the mutation boundary; never trust derived caller data.
      const result = prepareScore(preview.original);
      if (!result.ok) return false;
      if (!asCopy && scores.some(entry => entry.score.title === result.score.title)) return false;
      scores = Object.freeze([...scores, Object.freeze({ id: crypto.randomUUID(), kind: 'custom' as const, score: result.score })]);
      revision++; save(); return true;
    },
    previewEdit(id: string, input: ScoreInput): EditPreview {
      return { ...prepareScore(input), revision, duplicateTitle: false, id };
    },
    applyEdit(preview: EditPreview) {
      if (!preview.ok || preview.revision !== revision || !scores.some(entry => entry.id === preview.id)) return false;
      const result = prepareScore(preview.original);
      if (!result.ok) return false;
      scores = Object.freeze(scores.map(entry => entry.id === preview.id
        ? Object.freeze({ ...entry, score: result.score }) : entry));
      revision++; save(); return true;
    },
    previewDelete(id: string): DeletePreview { return Object.freeze({ id, revision }); },
    applyDelete(preview: DeletePreview) {
      if (preview.revision !== revision || !scores.some(entry => entry.id === preview.id)) return false;
      scores = Object.freeze(scores.filter(entry => entry.id !== preview.id));
      revision++; save(); return true;
    },
    setPreferences(next: Preferences) {
      if (!validPreferences(next)) throw new RangeError('Invalid preferences');
      preferences = Object.freeze({ ...next }); revision++; save();
    },
  };
}

function validPreferences(value: unknown): value is Preferences {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return typeof p.rate === 'number' && Number.isFinite(p.rate) && Math.abs(p.rate * 20 - Math.round(p.rate * 20)) < 1e-9 && p.rate >= 0.25 && p.rate <= 1.5 && typeof p.bassTolerance === 'boolean' && (p.language === 'zh' || p.language === 'en');
}
