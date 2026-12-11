import { rows, type Input, type PerformanceInput } from './contracts';
export function createBrowserInput(isEnabled: () => boolean = () => true): Input {
  const pauseListeners = new Set<() => void>();
  const held = new Map<string, string>();
  const listeners = new Set<(event: PerformanceInput) => void>();
  const emit = (note: string, source: string, down: boolean) => {
    const id = `${source}:${note}`;
    if (down === held.has(id)) return;
    if (down) held.set(id, note); else held.delete(id);
    listeners.forEach(listener => listener({ note, source, down }));
  };
  const clear = () => {
    for (const [id, note] of [...held]) emit(note, id.slice(0, id.lastIndexOf(':')), false);
  };
  const noteAt = (event: KeyboardEvent) => {
    const note = event.code.startsWith('Key') ? event.code.slice(3) : '';
    return rows.some(row => row.includes(note)) && note.length === 1 ? note : undefined;
  };
  const keydown = (event: KeyboardEvent) => {
    const note = noteAt(event);
    const editing = event.composedPath().some(target => target instanceof HTMLElement &&
      (target.matches('input,textarea,select,[role="textbox"]') || target.isContentEditable));
    if (!isEnabled() || !note || event.repeat || event.isComposing || editing || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    emit(note, 'keyboard', true);
  };
  const keyup = (event: KeyboardEvent) => {
    const note = noteAt(event);
    if (note) emit(note, 'keyboard', false);
  };
  const pause = () => { clear(); pauseListeners.forEach(listener => listener()); };
  const visibility = () => { if (document.hidden) pause(); };
  window.addEventListener('keydown', keydown);
  window.addEventListener('keyup', keyup);
  window.addEventListener('blur', pause);
  document.addEventListener('visibilitychange', visibility);
  return {
    onPause(listener) { pauseListeners.add(listener); return () => { pauseListeners.delete(listener); }; },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    virtual: emit, clear,
    dispose() {
      clear(); listeners.clear(); pauseListeners.clear();
      window.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', pause); document.removeEventListener('visibilitychange', visibility);
    },
  };
}
