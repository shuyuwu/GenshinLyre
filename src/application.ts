import { prepareScore } from './score';
import type { Input, Sound } from './contracts';
export type AudioState = 'locked' | 'loading' | 'ready' | 'error';
export function createApplication(input: Input, sound: Sound, render: (state: AudioState, held: ReadonlySet<string>) => void) {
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
  display();
  return { previewScore: prepareScore, initialize, virtual: input.virtual, refresh: display, dispose() { unsubscribe(); input.dispose(); } };
}
