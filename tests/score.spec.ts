import { setLanguage, openEditor } from './ui';
import { test, expect } from '@playwright/test';
import { prepareScore, timelineAt } from '../src/score';

test('prepare pasted lines and share original-speed and half-speed event times', () => {
  const result = prepareScore({ title: '  Song  ', originalBpm: 60, rawText: '/sd\n\nD/' });
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('Expected valid score');
  expect(result.score.title).toBe('Song');
  expect(result.original.rawText).toBe('/sd\n\nD/');
  expect(result.normalizedText).toBe('/SD/\n/D/');
  expect(timelineAt(result.score).events.map(event => event.at)).toEqual([0, 500, 1000]);
  expect(timelineAt(result.score, 0.5).events.map(event => event.at)).toEqual([0, 1000, 2000]);
});

for (const [text, times, notes] of [
  ['/(SQ)/', [0], [['Q', 'S']]],
  ['/SD/', [0, 500], [['S'], ['D']]],
  ['/(BW) QQ/', [0, 500, 750], [['B', 'W'], ['Q'], ['Q']]],
  ['/QWQ/', [0, 1000 / 3, 2000 / 3], [['Q'], ['W'], ['Q']]],
  ['/(SQ)QD/', [0, 1000 / 3, 2000 / 3], [['Q', 'S'], ['Q'], ['D']]],
  ['/S D/', [0, 500], [['S'], ['D']]],
  ['/(MY) (BT) /', [0, 500], [['M', 'Y'], ['B', 'T']]],
  ['/(BW) (XS)D/', [0, 500, 750], [['B', 'W'], ['S', 'X'], ['D']]],
  ['/S B/\n/G E/', [0, 500, 1000, 1500], [['S'], ['B'], ['G'], ['E']]],
] as const) {
  test(`requirements example ${text}`, () => {
    const result = prepareScore({ title: 'Song', originalBpm: 60, rawText: text });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Expected valid score');
    expect(timelineAt(result.score).events.map(event => event.at)).toEqual(times);
    expect(result.score.events.map(event => event.notes)).toEqual(notes);
  });
}

test('blank lines share boundaries while inline empty beats remain in the timeline', () => {
  const result = prepareScore({ title: 'Song', originalBpm: 60, rawText: 'S\r\n \r\n//D/ /' });
  if (!result.ok) throw new Error('Expected valid score');
  expect(result.normalizedText).toBe('/S/\n//D/ /');
  expect(result.score.beats).toHaveLength(4);
  expect(timelineAt(result.score).events.map(event => event.at)).toEqual([0, 2000]);
  expect(timelineAt(result.score, 1, { start: 2, end: 2 })).toMatchObject({ events: [], duration: 1000 });
  expect(timelineAt(result.score, 1, { start: 3, end: 4 }).events.map(event => event.at)).toEqual([0]);
});

for (const [text, code, column] of [
  ['/S-/', 'character', 3], ['/(SQ/', 'unpaired', 2], ['/S)/', 'unpaired', 3],
  ['/((SQ))/', 'nested', 3], ['/(S Q)/', 'chordWhitespace', 4],
  ['/()/', 'emptyChord', 2], ['/(Ss)/', 'duplicate', 4],
] as const) {
  test(`locate ${code} in ${text} and retain correction parameters`, () => {
    const result = prepareScore({ title: 'Song', originalBpm: 60, rawText: `S\n/D${text}` });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected invalid score');
    expect(result.errors).toContainEqual(expect.objectContaining({ code, line: 2, beat: 2, column: column + 2, params: expect.objectContaining({ example: expect.any(String) }) }));
    expect(result.original.rawText).toBe(`S\n/D${text}`);
  });
}

test('title, BPM and empty-score validation cannot produce a playable score', () => {
  for (const originalBpm of [19, 301, 60.5, NaN, Infinity]) {
    expect(prepareScore({ title: 'Song', originalBpm, rawText: '/S/' })).toMatchObject({ ok: false, errors: expect.arrayContaining([expect.objectContaining({ code: 'bpm' })]) });
  }
  for (const originalBpm of [20, 300]) expect(prepareScore({ title: 'Song', originalBpm, rawText: '/S/' }).ok).toBe(true);
  expect(prepareScore({ title: ' \t', originalBpm: 60, rawText: '/S/' })).toMatchObject({ ok: false });
  for (const rawText of ['', '\n', '/ /', '//']) expect(prepareScore({ title: 'Song', originalBpm: 60, rawText })).toMatchObject({ ok: false, errors: expect.arrayContaining([expect.objectContaining({ code: 'empty' })]) });
});

test('versioned performance identity ignores metadata and equivalent formatting but preserves group structure', () => {
  const identity = (rawText: string, originalBpm = 60) => {
    const result = prepareScore({ title: 'Song', originalBpm, rawText });
    if (!result.ok) throw new Error('Expected valid score');
    return result.score.contentId;
  };
  expect(identity('/(SQ)D/')).toEqual({ version: 1, value: 'Q+S,D' });
  expect(identity(' (qs)d ', 120)).toEqual(identity('/(SQ)D/'));
  expect(identity('/S/\n/D/')).toEqual(identity('s/d'));
  expect(identity('/SD/')).not.toEqual(identity('/S D/'));
  expect(identity('/S//D/')).not.toEqual(identity('/S/D/'));
});

test('invalid timeline rate or range fails explicitly instead of truncating', () => {
  const result = prepareScore({ title: 'Song', originalBpm: 60, rawText: '/S/D/' });
  if (!result.ok) throw new Error('Expected valid score');
  for (const rate of [0, 0.24, 1.51, 0.33, NaN, Infinity]) expect(() => timelineAt(result.score, rate)).toThrow(RangeError);
  for (const range of [{ start: 0, end: 1 }, { start: 2, end: 1 }, { start: 1, end: 3 }, { start: 1.5, end: 2 }]) expect(() => timelineAt(result.score, 1, range)).toThrow(RangeError);
});

test('pasted score preview keeps input, locates corrections and switches language', async ({ page }) => {
  await page.goto('/');
  await setLanguage(page, 'en');
  await openEditor(page);
  await page.getByLabel('Song title').fill('  My song  ');
  await page.getByLabel('Original BPM').fill('60');
  await page.getByLabel('Score text').fill('/sd\nD/');
  await page.getByRole('button', { name: 'Preview score' }).click();
  await expect(page.locator('#score-preview')).toContainText('My song');
  await expect(page.locator('#normalized-score')).toHaveText('/SD/\n/D/');
  await expect(page.getByLabel('Score text')).toHaveValue('/sd\nD/');
  await page.getByLabel('Score text').fill('/S/\n/(SS)/');
  await expect(page.locator('#score-preview')).toBeEmpty();
  await page.getByRole('button', { name: 'Preview score' }).click();
  await expect(page.locator('#score-errors')).toContainText('Line 2 · Beat 1 · Column 4');
  await expect(page.locator('#score-errors')).toContainText('Duplicate');
  await setLanguage(page, 'zh');
  await expect(page.locator('#score-errors')).toContainText('重复');
  await expect(page.locator('#score-errors')).toContainText('第 2 行');
  await page.locator('#tab-perform').click();
  await page.getByRole('button', { name: '启用声音' }).click();
  await expect(page.getByRole('status')).toContainText('就绪');
  await page.locator('[data-note="A"]').click();
});

test('case equivalence applies to ASCII note keys and preserves invalid character positions', () => {
  for (const rawText of ['/ß/', '/ſ/', '/ı/']) {
    const result = prepareScore({ title: 'Song', originalBpm: 60, rawText });
    expect(result).toMatchObject({ ok: false, errors: expect.arrayContaining([expect.objectContaining({ code: 'character', column: 2 })]) });
  }
});

test('a lone boundary line adds no beat while a double boundary retains an empty beat', () => {
  const result = prepareScore({ title: 'Song', originalBpm: 60, rawText: '/S/\n/\n/D/' });
  if (!result.ok) throw new Error('Expected valid score');
  expect(result.score.beats).toHaveLength(2);
  expect(timelineAt(result.score).events.map(event => event.at)).toEqual([0, 1000]);
});


test('arbitrary groups and dense events evenly share each beat at every speed', () => {
  const prepared = prepareScore({ title: 'Song', originalBpm: 60, rawText: '/SD F QWE/' });
  if (!prepared.ok) throw new Error('Expected valid score');
  const expected = [0, 1000 / 6, 1000 / 3, 2000 / 3, 7000 / 9, 8000 / 9];
  for (const rate of [0.25, 0.5, 1, 1.5]) {
    const timeline = timelineAt(prepared.score, rate);
    timeline.events.forEach((event, i) => expect(event.at).toBeCloseTo(expected[i] / rate));
    expect(timeline.duration).toBe(1000 / rate);
    expect(timeline.events.at(-1)!.at).toBeLessThan(timeline.duration);
  }
  for (const rawText of ['/A S D/', '/SDF/', '/SD A/', '/A SD/', `/${'Q'.repeat(100)}/`]) {
    const result = prepareScore({ title: 'Dense', originalBpm: 300, rawText });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Expected valid dense score');
    expect(result.score.events[0].at).toBe(0);
    expect(result.score.events.at(-1)!.at).toBeLessThan(200);
  }
});
