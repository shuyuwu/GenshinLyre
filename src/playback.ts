import { timelineAt, type ValidScore } from './score';
import type { PerformanceOutput } from './contracts';
export type PlaybackAction = { type: 'start' | 'tick' | 'pause' | 'resume' | 'restart'; now: number } | { type: 'rate'; now: number; rate: number };
export type PlaybackSnapshot = Readonly<{
  phase: 'idle' | 'running' | 'paused' | 'ended'; position: number; duration: number;
  rate: number; runId: string; beat: number; progress: number;
  current: readonly string[]; next: readonly string[]; line: number;
}>;
let sequence = 0;
export function createPlayback(score: ValidScore) {
  let rate = 1;
  let timeline = timelineAt(score, rate);
  let phase: PlaybackSnapshot['phase'] = 'idle';
  let position = 0; let anchor = 0; let last = -Infinity;
  let runId = ''; let remaining = timeline.events;
  return {
    dispatch(action: PlaybackAction) {
      if (!Number.isFinite(action.now) || action.now < last) throw new Error('Non-monotonic time');
      if (action.type === 'rate') timelineAt(score, action.rate);
      last = action.now;
      if (phase === 'running') {
        position = Math.min(timeline.duration, action.now - anchor);
        if (position === timeline.duration) phase = 'ended';
      }
      let cancel: string | undefined;
      let outputs: PerformanceOutput[] = [];
      if (action.type === 'pause' || action.type === 'rate' || action.type === 'restart' || action.type === 'start') {
        cancel = runId || undefined;
        // Events at the pause instant have already triggered; never replay them.
        remaining = timeline.events.filter(event => event.at > position || (phase === 'idle' && event.at === position));
        if (phase === 'running') phase = 'paused';
      }
      if (action.type === 'rate') {
        position = position * rate / action.rate;
        rate = action.rate; timeline = timelineAt(score, rate);
        remaining = timeline.events.filter(event => event.at > position || (phase === 'idle' && event.at === position));
      }
      if (action.type === 'start' || action.type === 'restart') {
        position = 0; remaining = timeline.events;
      }
      if (action.type === 'start' || action.type === 'restart' || (action.type === 'resume' && phase === 'paused')) {
        phase = 'running'; anchor = action.now - position;
        runId = `playback-${++sequence}`;
        outputs = remaining.flatMap(event => event.notes.map(note => ({ note, runId, at: anchor + event.at })));
      }
      const beatIndex = Math.min(score.beats.length - 1, Math.floor(position / timeline.beatDuration));
      const currentIndex = timeline.events.findIndex(event => event.at >= position);
      const current = currentIndex < 0 ? undefined : timeline.events[currentIndex];
      const next = currentIndex < 0 ? undefined : timeline.events[currentIndex + 1];
      const snapshot: PlaybackSnapshot = Object.freeze({ phase, position, duration: timeline.duration, rate, runId,
        beat: beatIndex + 1, progress: phase === 'ended' ? 1 : position / timeline.beatDuration % 1,
        current: current?.notes ?? [], next: next?.notes ?? [], line: score.beats[beatIndex].line });
      return { snapshot, outputs, cancel };
    },
  };
}
