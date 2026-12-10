import { rows, type Note } from './contracts';

export type ScoreInput = Readonly<{ title: string; originalBpm: number; rawText: string }>;
export type ScoreEvent = Readonly<{ id: string; notes: readonly Note[]; at: number; beat: number; group: number }>;
export type ScoreGroup = Readonly<{ events: readonly ScoreEvent[] }>;
export type ScoreBeat = Readonly<{ line: number; lineBeat: number; groups: readonly ScoreGroup[] }>;
export type ScoreErrorCode = 'title' | 'bpm' | 'empty' | 'character' | 'unpaired' | 'nested' | 'chordWhitespace' | 'emptyChord' | 'duplicate' | 'groups' | 'overflow';
export type ScoreError = Readonly<{
  code: ScoreErrorCode; line: number; beat: number; column: number;
  params: Readonly<{ example: string; value?: string }>;
}>;
export type ValidScore = Readonly<{
  title: string; originalBpm: number; rawText: string; beats: readonly ScoreBeat[];
  events: readonly ScoreEvent[]; duration: number;
  contentId: Readonly<{ version: 1; value: string }>;
}>;
export type PreparedScore = Readonly<{
  original: ScoreInput; normalizedText: string;
}> & (Readonly<{ ok: true; score: ValidScore }> | Readonly<{ ok: false; errors: readonly ScoreError[] }>);
export type BeatRange = Readonly<{ start: number; end: number }>;
export type Timeline = Readonly<{ events: readonly ScoreEvent[]; duration: number; beatDuration: number; range: BeatRange }>;

/** Prepare once at the import boundary; ordinary score errors are structured results. */
export function prepareScore(input: ScoreInput): PreparedScore {
  const original = Object.freeze({ ...input });
  const errors: ScoreError[] = [];
  const beats: ScoreBeat[] = [];
  const events: ScoreEvent[] = [];
  const normalized: string[] = [];
  const beatDuration = 60000 / input.originalBpm;
  const addError = (code: ScoreErrorCode, line: number, beat: number, column: number, example: string, value?: string) => {
    errors.push(Object.freeze({ code, line, beat, column, params: Object.freeze({ example, value }) }));
  };
  if (!input.title.trim()) addError('title', 1, 1, 1, 'Windsong');
  const validBpm = Number.isInteger(input.originalBpm) && input.originalBpm >= 20 && input.originalBpm <= 300;
  if (!validBpm) addError('bpm', 1, 1, 1, '60');
  input.rawText.split(/\r\n|\r|\n/).forEach((rawLine, lineIndex) => {
    const text = rawLine.trim().replace(/[a-z]/g, key => key.toUpperCase());
    if (!text) return;
    const leading = rawLine.length - rawLine.trimStart().length;
    const hasStart = text.startsWith('/');
    const bounded = `${hasStart ? '' : '/'}${text}${text.endsWith('/') ? '' : '/'}`;
    normalized.push(bounded);
    if (bounded === '/') return;
    let column = hasStart ? leading + 2 : leading + 1;
    bounded.slice(1, -1).split('/').forEach((part, beatIndex) => {
      const line = lineIndex + 1;
      const lineBeat = beatIndex + 1;
      const groups: ScoreGroup[] = [];
      // Whitespace inside parentheses is an error, never a group separator.
      const tokens: { text: string; offset: number }[] = [];
      let depth = 0; let start = -1;
      for (let i = 0; i <= part.length; i++) {
        const char = part[i];
        if (i === part.length || (/\s/.test(char) && depth === 0)) {
          if (start >= 0) tokens.push({ text: part.slice(start, i), offset: start });
          start = -1;
        } else {
          if (start < 0) start = i;
          if (char === '(') depth++;
          if (char === ')') depth = Math.max(0, depth - 1);
        }
      }
      if (tokens.length > 2) addError('groups', line, lineBeat, column, '/A S/D/');
      tokens.forEach((token, groupIndex) => {
        const parsed: { notes: Note[]; offset: number }[] = [];
        const error = (code: ScoreErrorCode, offset: number, example: string, value?: string) => addError(code, line, lineBeat, column + token.offset + offset, example, value);
        for (let i = 0; i < token.text.length; i++) {
          const char = token.text[i];
          if (rows.some(row => row.includes(char))) parsed.push({ notes: [char], offset: i });
          else if (char === '(') {
            const opening = i; const notes: Note[] = []; let nesting = 1;
            for (i++; i < token.text.length; i++) {
              const key = token.text[i];
              if (key === '(') { nesting++; error('nested', i, '/(SQ)/'); }
              else if (key === ')') { nesting--; if (nesting === 0) break; }
              else if (/\s/.test(key)) error('chordWhitespace', i, '/(SQ)/');
              else if (!rows.some(row => row.includes(key))) error('character', i, '/(SQ)/', key);
              else if (notes.includes(key)) error('duplicate', i, `/${`(${[...new Set(notes)].join('')})`}/`, key);
              else notes.push(key);
            }
            if (nesting !== 0) error('unpaired', opening, '/(SQ)/');
            if (!notes.length) error('emptyChord', opening, '/(SQ)/');
            if (notes.length) parsed.push({ notes: notes.sort(), offset: opening });
          } else if (char === ')') error('unpaired', i, '/(SQ)/');
          else error('character', i, '/S//D/', char);
        }
        const fraction = tokens.length === 1 ? 0.5 : groupIndex === 0 ? 0.25 : 0.75;
        const end = tokens.length === 1 || groupIndex > 0 ? 1 : 0.5;
        const groupEvents = parsed.map((event, eventIndex) => {
          const offset = fraction * beatDuration + eventIndex * 60;
          if (validBpm && offset >= end * beatDuration) error('overflow', event.offset, '/S/D/');
          return Object.freeze({ id: `${beats.length + 1}:${groupIndex + 1}:${eventIndex + 1}`, notes: Object.freeze(event.notes), at: beats.length * beatDuration + offset, beat: beats.length + 1, group: groupIndex + 1 });
        });
        groups.push(Object.freeze({ events: Object.freeze(groupEvents) }));
        events.push(...groupEvents);
      });
      beats.push(Object.freeze({ line, lineBeat, groups: Object.freeze(groups) }));
      column += part.length + 1;
    });
  });
  if (!events.length) addError('empty', 1, 1, 1, '/S/');
  const base = { original, normalizedText: normalized.join('\n') };
  if (errors.length) return Object.freeze({ ...base, ok: false, errors: Object.freeze(errors) });
  // v1 grammar: '/' delimits beats, ' ' groups, ',' events, '+' sorted chord keys.
  // Delimiters cannot occur in note keys. Metadata and BPM are deliberately excluded.
  const value = beats.map(beat => beat.groups.map(group => group.events.map(event => event.notes.join('+')).join(',')).join(' ')).join('/');
  const score = Object.freeze({ title: input.title.trim(), originalBpm: input.originalBpm, rawText: input.rawText,
    beats: Object.freeze(beats), events: Object.freeze(events), duration: beats.length * beatDuration,
    contentId: Object.freeze({ version: 1 as const, value }) });
  return Object.freeze({ ...base, ok: true, score });
}

/** Beat ranges are inclusive and one-based; event times are relative to range start. */
export function timelineAt(score: ValidScore, rate = 1, beatRange: BeatRange = { start: 1, end: score.beats.length }): Timeline {
  if (!Number.isFinite(rate) || rate < 0.25 || rate > 1.5 || Math.abs(rate * 20 - Math.round(rate * 20)) > 1e-9) {
    throw new RangeError('Invalid speed rate: expected 0.25–1.5 in steps of 0.05');
  }
  const { start, end } = beatRange;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > score.beats.length) {
    throw new RangeError('Invalid beat range: expected inclusive whole beats within the score');
  }
  const originalBeat = 60000 / score.originalBpm;
  return Object.freeze({ events: Object.freeze(score.events.filter(event => event.beat >= start && event.beat <= end)
    .map(event => Object.freeze({ ...event, at: (event.at - (start - 1) * originalBeat) / rate }))),
    duration: (end - start + 1) * originalBeat / rate, beatDuration: originalBeat / rate, range: Object.freeze({ start, end }) });
}
