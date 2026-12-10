import { test, expect } from '@playwright/test';
import { prepareScore, timelineAt } from '../src/score';

test('prepare pasted lines and share original-speed and half-speed event times', () => {
  const result = prepareScore({ title: '  Song  ', originalBpm: 60, rawText: '/sd\n\nD/' });
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('Expected valid score');
  expect(result.score.title).toBe('Song');
  expect(result.original.rawText).toBe('/sd\n\nD/');
  expect(result.normalizedText).toBe('/SD/\n/D/');
  expect(timelineAt(result.score).events.map(event => event.at)).toEqual([500, 560, 1500]);
  expect(timelineAt(result.score, 0.5).events.map(event => event.at)).toEqual([1000, 1120, 3000]);
});

for (const [text, times, notes] of [
  ['/(SQ)/', [500], [['Q', 'S']]],
  ['/SD/', [500, 560], [['S'], ['D']]],
  ['/S D/', [250, 750], [['S'], ['D']]],
  ['/(MY) (BT) /', [250, 750], [['M', 'Y'], ['B', 'T']]],
  ['/(BW) (XS)D/', [250, 750, 810], [['B', 'W'], ['S', 'X'], ['D']]],
  ['/S B/\n/G E/', [250, 750, 1250, 1750], [['S'], ['B'], ['G'], ['E']]],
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
  expect(timelineAt(result.score).events.map(event => event.at)).toEqual([500, 2500]);
  expect(timelineAt(result.score, 1, { start: 2, end: 2 })).toMatchObject({ events: [], duration: 1000 });
  expect(timelineAt(result.score, 1, { start: 3, end: 4 }).events.map(event => event.at)).toEqual([500]);
});

for (const [text, code, column] of [
  ['/S-/', 'character', 3], ['/(SQ/', 'unpaired', 2], ['/S)/', 'unpaired', 3],
  ['/((SQ))/', 'nested', 3], ['/(S Q)/', 'chordWhitespace', 4],
  ['/()/', 'emptyChord', 2], ['/(Ss)/', 'duplicate', 4], ['/A S D/', 'groups', 2],
] as const) {
  test(`locate ${code} in ${text} and retain correction parameters`, () => {
    const result = prepareScore({ title: 'Song', originalBpm: 60, rawText: `S\n/D${text}` });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected invalid score');
    expect(result.errors).toContainEqual(expect.objectContaining({ code, line: 2, beat: 2, column: column + 2, params: expect.objectContaining({ example: expect.any(String) }) }));
    expect(result.original.rawText).toBe(`S\n/D${text}`);
  });
}

test('events must be strictly before the group end at original BPM', () => {
  for (const [rawText, originalBpm] of [['/SDF/', 300], ['/SD A/', 250], ['/A SD/', 250], ['/ASDFGHJQWE/', 60]] as const) {
    const result = prepareScore({ title: 'Song', originalBpm, rawText });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some(error => error.code === 'overflow')).toBe(true);
  }
  expect(prepareScore({ title: 'Song', originalBpm: 249, rawText: '/SD A/' }).ok).toBe(true);
});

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
  await page.getByRole('combobox').selectOption('en');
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
  await page.getByRole('combobox').selectOption('zh');
  await expect(page.locator('#score-errors')).toContainText('重复');
  await expect(page.locator('#score-errors')).toContainText('第 2 行');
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
  expect(timelineAt(result.score).events.map(event => event.at)).toEqual([500, 1500]);
});
