import { timelineAt, type ValidScore } from './score';
import type { PerformanceInput, PerformanceOutput } from './contracts';
export type PracticeAction = { type: 'start' | 'restart' | 'pause' | 'resume' | 'tick'; now: number }
  | { type: 'bassTolerance'; now: number; enabled: boolean }
  | { type: 'input'; now: number; input: PerformanceInput };
export type PracticeSnapshot = Readonly<{
  phase: 'idle' | 'running' | 'paused' | 'ended';
  current: readonly string[]; next: readonly string[]; beat: number; line: number;
  bassTolerance: boolean; bassErrors: Readonly<{ missing: readonly string[]; extra: readonly string[] }>;
  completed: number; total: number; feedback: 'ready' | 'correct' | 'wrong' | 'release';
}>;
let sequence = 0;
/** Waiting practice: time limits chord attempts, never advancement through the score. */
export function createPractice(config: { score: ValidScore; mode: 'waiting'; bassTolerance?: boolean }) {
  const events = timelineAt(config.score, 1).events;
  let bassTolerance = config.bassTolerance ?? false;
  let bassErrors = { missing: [] as string[], extra: [] as string[] };
  const isBass = (key: string) => 'ZXCVBNM'.includes(key);
  const tolerant = () => bassTolerance && events[index]?.notes.some(isBass) && events[index]?.notes.some(key => !isBass(key));
  const held = new Map<string, string>();
  let received = new Set<string>();
  let blocked = new Set<string>();
  let first: number | undefined;
  let last = -Infinity;
  let index = 0;
  let phase: PracticeSnapshot['phase'] = 'idle';
  let feedback: PracticeSnapshot['feedback'] = 'ready';
  let runId = `practice-${++sequence}`;
  const resetAttempt = () => { received = new Set(); first = undefined; };
  const fail = () => { blocked = new Set(held.values()); resetAttempt(); feedback = blocked.size ? 'release' : 'wrong'; };
  return {
    dispatch(action: PracticeAction) {
      if (!Number.isFinite(action.now) || action.now < last) throw new Error('Non-monotonic time');
      last = action.now;
      const outputs: PerformanceOutput[] = [];
      // Input at the deadline is eligible: 100 ms for tolerant mixed chords, otherwise 200 ms.
      if (phase === 'running' && first !== undefined && action.now > first + (tolerant() ? 100 : 200)) fail();
      if (action.type === 'bassTolerance') {
        bassTolerance = action.enabled; resetAttempt(); blocked = new Set(held.values());
        bassErrors = { missing: [], extra: [] }; feedback = blocked.size ? 'release' : 'ready';
      }
      if (action.type === 'start' || action.type === 'restart') {
        bassErrors = { missing: [], extra: [] }; index = 0; phase = 'running'; resetAttempt(); blocked.clear(); feedback = 'ready';
        runId = `practice-${++sequence}`;
      } else if (action.type === 'pause' && phase === 'running') {
        phase = 'paused'; resetAttempt(); blocked.clear(); feedback = 'ready';
      } else if (action.type === 'resume' && phase === 'paused') phase = 'running';
      if (action.type === 'input') {
        const { note, source, down } = action.input;
        const id = `${source}:${note}`;
        const repeated = held.has(id);
        if (down) held.set(id, note); else held.delete(id);
        if (!down && ![...held.values()].includes(note)) blocked.delete(note);
        if (down && !repeated) {
          outputs.push({ note, runId, at: action.now });
          if (phase === 'running') {
            if (blocked.size) { blocked.add(note); feedback = 'release'; }
            else {
              const target = events[index].notes;
              const relaxed = tolerant();
              if (!received.size) bassErrors = { missing: [], extra: [] };
              received.add(note);
              if (relaxed) bassErrors = {
                missing: target.filter(key => isBass(key) && !received.has(key)),
                extra: [...received].filter(key => isBass(key) && !target.includes(key)),
              };
              if (!target.includes(note) && !(relaxed && isBass(note))) fail();
              else {
                if (!relaxed || !isBass(note)) first ??= action.now;
                if (target.filter(key => !relaxed || !isBass(key)).every(key => received.has(key))) {
                  index++; resetAttempt(); feedback = 'correct';
                  if (index === events.length) phase = 'ended';
                }
              }
            }
          }
        }
        if (!blocked.size && feedback === 'release') feedback = 'wrong';
      }
      const current = events[index]; const next = events[index + 1];
      const beat = current?.beat ?? events[events.length - 1].beat;
      const snapshot: PracticeSnapshot = Object.freeze({ phase, bassTolerance,
        bassErrors: Object.freeze({ missing: Object.freeze([...bassErrors.missing]), extra: Object.freeze([...bassErrors.extra]) }),
        current: Object.freeze([...(current?.notes ?? [])]), next: Object.freeze([...(next?.notes ?? [])]),
        beat, line: config.score.beats[beat - 1].line, completed: index, total: events.length, feedback });
      return { snapshot, outputs };
    },
  };
}
