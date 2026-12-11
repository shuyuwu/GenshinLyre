import { createPractice, type PracticeSnapshot } from './practice';
import { prepareScore, type ScoreInput, type ValidScore } from './score';
import type { DataSnapshot, Preferences, SavePreview } from './local-data';
import { createPlayback, type PlaybackAction, type PlaybackSnapshot } from './playback';
import type { Input, Sound } from './contracts';
export type AudioState = 'locked' | 'loading' | 'ready' | 'error';
export interface LocalData {
  exportScores(ids?: readonly string[]): string;
  previewImport(raw: string): import('./local-data').ImportPreview;
  applyImport(preview: import('./local-data').ImportPreview, choices?: readonly import('./local-data').ImportChoice[]): boolean;
  snapshot(): DataSnapshot;
  retrySave(): boolean;
  previewEdit(id: string, input: ScoreInput): import('./local-data').EditPreview;
  applyEdit(preview: import('./local-data').EditPreview): boolean;
  previewDelete(id: string): import('./local-data').DeletePreview;
  applyDelete(preview: import('./local-data').DeletePreview): boolean;
  previewSave(input: ScoreInput): SavePreview;
  applySave(preview: SavePreview, asCopy?: boolean): boolean;
  setPreferences(next: Preferences): void;
}
export function createApplication(input: Input, sound: Sound, data: LocalData, render: (state: AudioState, held: ReadonlySet<string>) => void) {
  let player: ReturnType<typeof createPlayback> | undefined;
  let practice: ReturnType<typeof createPractice> | undefined;
  let practiceListener: (snapshot: PracticeSnapshot, score: ValidScore) => void = () => {};
  let generation = 0;
  let playbackListener: (snapshot: PlaybackSnapshot, score: ValidScore) => void = () => {};
  let selected: ValidScore | undefined;
  const control = (action: PlaybackAction) => {
    if (action.type !== 'tick') generation++;
    if (practice && selected) {
      if (action.type === 'rate') { practiceListener(practice.dispatch({ type: 'pause', now: action.now }).snapshot, selected); return; }
      practiceListener(practice.dispatch(action).snapshot, selected); return;
    }
    if (!player || !selected) return;
    let transition = player.dispatch(action);
    if (transition.cancel) sound.cancel(transition.cancel);
    try { transition.outputs.forEach(output => sound.play(output)); }
    catch { state = 'error'; transition = player.dispatch({ type: 'pause', now: action.now }); sound.cancel(transition.snapshot.runId); display(); }
    playbackListener(transition.snapshot, selected);
  };
  let state: AudioState = 'locked';
  const held = new Map<string, string>();
  const display = () => render(state, new Set(held.values()));
  let initializing: Promise<void> | undefined;
  const initialize = () => {
    if (state === 'ready') return Promise.resolve();
    if (initializing) return initializing;
    state = 'loading'; display();
    initializing = sound.initialize().then(() => { state = 'ready'; }, () => { state = 'error'; })
      .finally(() => { initializing = undefined; display(); });
    return initializing;
  };
  const unsubscribe = input.subscribe(event => {
    const id = `${event.source}:${event.note}`;
    const heldBeforeInput = held.has(id);
    if (event.down) held.set(id, event.note); else held.delete(id);
    if (practice && selected && state === 'ready') {
      const now = performance.now();
      if (event.down && !heldBeforeInput) practice.dispatch({ type: 'resume', now });
      const transition = practice.dispatch({ type: 'input', now, input: event });
      try { transition.outputs.forEach(output => sound.play(output)); } catch { state = 'error'; control({ type: 'pause', now: performance.now() }); }
      practiceListener(transition.snapshot, selected);
    } else if (event.down && state === 'ready') {
      try { sound.play({ note: event.note, runId: 'free-play', at: performance.now() }); }
      catch { state = 'error'; }
    }
    display();
  });
  const unsubscribePause = input.onPause(() => control({ type: 'pause', now: performance.now() }));
  const timer = setInterval(() => control({ type: 'tick', now: performance.now() }), 30);
  display();
  return {
    control,
    dataSnapshot: () => data.snapshot(),
    retrySave: () => data.retrySave(),
    exportScores: (ids?: readonly string[]) => data.exportScores(ids),
    previewImport: (raw: string) => data.previewImport(raw),
    applyImport: (preview: import('./local-data').ImportPreview, choices?: readonly import('./local-data').ImportChoice[]) => data.applyImport(preview, choices),
    previewEdit: (id: string, score: ScoreInput) => data.previewEdit(id, score),
    applyEdit: (preview: import('./local-data').EditPreview) => data.applyEdit(preview),
    previewDelete: (id: string) => data.previewDelete(id),
    applyDelete: (preview: import('./local-data').DeletePreview) => data.applyDelete(preview),
    previewSave: (score: ScoreInput) => data.previewSave(score),
    applySave: (preview: SavePreview, asCopy = false) => data.applySave(preview, asCopy),
    setPreferences(changes: Partial<Preferences>) {
      data.setPreferences({ ...data.snapshot().preferences, ...changes });
      if (changes.bassTolerance !== undefined && practice && selected)
        practiceListener(practice.dispatch({ type: 'bassTolerance', enabled: changes.bassTolerance, now: performance.now() }).snapshot, selected);
    },
    leavePerformance() { control({ type: 'pause', now: performance.now() }); input.clear(); },
    onPractice(listener: typeof practiceListener) { practiceListener = listener; },
    onPlayback(listener: typeof playbackListener) { playbackListener = listener; },
    async selectScore(score: ValidScore, mode: 'playback' | 'waiting' = 'playback') {
      const rate = data.snapshot().preferences.rate;
      control({ type: 'pause', now: performance.now() });
      const request = ++generation;
      await initialize();
      if (request !== generation || state !== 'ready') return;
      practice = undefined; selected = score; player = createPlayback(score);
      control({ type: 'rate', rate, now: performance.now() });
      if (mode === 'waiting') {
        practice = createPractice({ score, mode: 'waiting', bassTolerance: data.snapshot().preferences.bassTolerance });
        for (const [id, note] of held) practice.dispatch({ type: 'input', now: performance.now(), input: { note, source: id.slice(0, id.lastIndexOf(':')), down: true } });
      }
      control({ type: 'start', now: performance.now() });
    }, previewScore: prepareScore, initialize, virtual: input.virtual, refresh: display, dispose() { generation++; control({ type: 'pause', now: performance.now() }); clearInterval(timer); unsubscribePause(); unsubscribe(); input.dispose(); } };
}
