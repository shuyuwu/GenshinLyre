import { prepareScore, type ValidScore } from './score';
import { createPlayback, type PlaybackAction, type PlaybackSnapshot } from './playback';
import type { Input, Sound } from './contracts';
export type AudioState = 'locked' | 'loading' | 'ready' | 'error';
export function createApplication(input: Input, sound: Sound, render: (state: AudioState, held: ReadonlySet<string>) => void) {
  let player: ReturnType<typeof createPlayback> | undefined;
  let generation = 0;
  let playbackListener: (snapshot: PlaybackSnapshot, score: ValidScore) => void = () => {};
  let selected: ValidScore | undefined;
  const control = (action: PlaybackAction) => {
    if (action.type !== 'tick') generation++;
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
    if (event.down) held.set(id, event.note); else held.delete(id);
    if (event.down && state === 'ready') {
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
    onPlayback(listener: typeof playbackListener) { playbackListener = listener; },
    async selectScore(score: ValidScore, rate = 1) {
      control({ type: 'pause', now: performance.now() });
      const request = ++generation;
      await initialize();
      if (request !== generation || state !== 'ready') return;
      selected = score; player = createPlayback(score);
      control({ type: 'rate', rate, now: performance.now() });
      control({ type: 'start', now: performance.now() });
    }, previewScore: prepareScore, initialize, virtual: input.virtual, refresh: display, dispose() { generation++; control({ type: 'pause', now: performance.now() }); clearInterval(timer); unsubscribePause(); unsubscribe(); input.dispose(); } };
}
