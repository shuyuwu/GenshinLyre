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
export type ImportPreview = Readonly<{ raw: string; revision: number; error?: 'json' | 'version' | 'format'; entries: readonly { prepared: ReturnType<typeof prepareScore>; candidates: readonly string[] }[] }>;
export type ImportChoice = Readonly<{ index: number; replaceId: string }>;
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
    retrySave() {
      // A failed load has no trusted baseline; never replace the unreadable snapshot.
      save();
      return status === 'saved';
    },
    exportScores(ids?: readonly string[]) {
      return JSON.stringify({ version: 1, scores: scores.filter(entry => !ids || ids.includes(entry.id)).map(({ score }) => ({ title: score.title, originalBpm: score.originalBpm, rawText: score.rawText })) }, null, 2);
    },
    previewImport(raw: string): ImportPreview { return previewImport(raw, revision, scores); },
    applyImport(preview: ImportPreview, choices: readonly ImportChoice[] = []) {
      if (preview.revision !== revision) return false;
      // Parse the original JSON again; neither validity flags nor preview entries are authoritative.
      const checked = previewImport(preview.raw, revision, scores);
      if (checked.error || !checked.entries.length || checked.entries.some(entry => !entry.prepared.ok)) return false;
      const targets = new Map<number, string>();
      for (const choice of choices) {
        if (targets.has(choice.index) || [...targets.values()].includes(choice.replaceId) || !checked.entries[choice.index]?.candidates.includes(choice.replaceId)) return false;
        targets.set(choice.index, choice.replaceId);
      }
      let next = [...scores];
      for (const [index, entry] of checked.entries.entries()) {
        if (!entry.prepared.ok) return false;
        const id = targets.get(index);
        const saved: SavedScore = Object.freeze({ id: id ?? crypto.randomUUID(), kind: 'custom', score: entry.prepared.score });
        if (id) next = next.map(existing => existing.id === id ? saved : existing);
        else next.push(saved);
      }
      scores = Object.freeze(next); revision++; save(); return true;
    },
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

function previewImport(raw: string, revision: number, scores: readonly SavedScore[]): ImportPreview {
  let value;
  try { value = JSON.parse(raw); } catch { return { raw, revision, error: 'json', entries: [] }; }
  if (!value || typeof value !== 'object') return { raw, revision, error: 'format', entries: [] };
  if (value.version !== 1) return { raw, revision, error: 'version', entries: [] };
  if (!Array.isArray(value.scores) || !value.scores.length || value.scores.some((entry: Record<string, unknown> | null) => !entry || typeof entry.title !== 'string' || typeof entry.originalBpm !== 'number' || typeof entry.rawText !== 'string')) return { raw, revision, error: 'format', entries: [] };
  return { raw, revision, entries: value.scores.map((entry: ScoreInput) => {
    const prepared = prepareScore({ title: entry.title, originalBpm: entry.originalBpm, rawText: entry.rawText });
    return { prepared, candidates: scores.filter(existing => existing.score.title === entry.title.trim()).map(existing => existing.id) };
  }) };
}

function validPreferences(value: unknown): value is Preferences {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return typeof p.rate === 'number' && Number.isFinite(p.rate) && Math.abs(p.rate * 20 - Math.round(p.rate * 20)) < 1e-9 && p.rate >= 0.25 && p.rate <= 1.5 && typeof p.bassTolerance === 'boolean' && (p.language === 'zh' || p.language === 'en');
}
