import { test, expect } from '@playwright/test';
import { prepareScore } from '../src/score';
import { createPractice } from '../src/practice';
import { openEditor, setLanguage } from './ui';
function session(rawText: string, bassTolerance = false) {
  const result = prepareScore({ title: 'Practice', originalBpm: 60, rawText });
  if (!result.ok) throw new Error('Invalid fixture');
  const practice = createPractice({ score: result.score, mode: 'waiting', bassTolerance });
  practice.dispatch({ type: 'start', now: 0 });
  return { practice, key: (note: string, down: boolean, now: number, source = 'keyboard') => practice.dispatch({ type: 'input', now, input: { note, down, source } }) };
}
test('chord completes at inclusive deadline, next input advances legato and skips rests', () => {
  const { key } = session('/(SQ)D//FF/');
  expect(key('S', true, 10).snapshot.current).toEqual(['Q', 'S']);
  expect(key('S', false, 20).outputs).toEqual([]);
  expect(key('Q', true, 210).snapshot.current).toEqual(['D']);
  expect(key('D', true, 210).snapshot.current).toEqual(['F']);
  expect(key('F', true, 210).snapshot.completed).toBe(3);
  expect(key('F', true, 211).snapshot.completed).toBe(3);
  key('F', false, 212);
  expect(key('F', true, 213).snapshot.phase).toBe('ended');
});
test('chord accepts completion just inside the relaxed 200 ms window', () => {
  const { key } = session('/(SQ)/');
  key('S', true, 0);
  expect(key('Q', true, 199).snapshot.phase).toBe('ended');
});
test('late chord and wrong keys require every involved held key to release', () => {
  const { key } = session('/(SQ)/');
  key('S', true, 1);
  expect(key('Q', true, 202).snapshot.feedback).toBe('release');
  key('S', false, 203); key('D', true, 204); key('Q', false, 205);
  expect(key('S', true, 206).snapshot.completed).toBe(0);
  key('D', false, 207); key('S', false, 208);
  key('Q', true, 209);
  expect(key('S', true, 309).snapshot.phase).toBe('ended');
});
test('wrong input sounds exactly what was pressed and immediately fails', () => {
  const { key } = session('/(SQ)/');
  key('S', true, 1);
  const wrong = key('D', true, 2, 'pointer');
  expect(wrong.outputs.map(o => o.note)).toEqual(['D']);
  expect(wrong.snapshot).toMatchObject({ completed: 0, feedback: 'release' });
});
test('pause clears partial attempt, held keys cannot be reused after resume or restart', () => {
  const { practice, key } = session('/(SQ)/');
  key('S', true, 1);
  practice.dispatch({ type: 'pause', now: 2 });
  key('Q', true, 3);
  practice.dispatch({ type: 'resume', now: 1000 });
  expect(key('S', true, 1001).snapshot.completed).toBe(0);
  key('S', false, 1002); key('Q', false, 1002);
  key('S', true, 1003); key('Q', true, 1004);
  const old = practice.dispatch({ type: 'restart', now: 1005 }).snapshot;
  expect(key('S', true, 1006).snapshot.completed).toBe(0);
  expect(old.current).toEqual(['Q', 'S']);
  expect(() => practice.dispatch({ type: 'tick', now: 0 })).toThrow('Non-monotonic');
});
test('tick expires chord only beyond 200 ms and does not advance by score time', () => {
  const { practice, key } = session('/(SQ)/D/');
  key('S', true, 1);
  expect(practice.dispatch({ type: 'tick', now: 201 }).snapshot.feedback).toBe('ready');
  expect(practice.dispatch({ type: 'tick', now: 202 }).snapshot.feedback).toBe('release');
  expect(practice.dispatch({ type: 'tick', now: 10000 }).snapshot.completed).toBe(0);
});
test('waiting practice combines virtual and physical input with bilingual feedback and controls', async ({ page }) => {
  await page.goto('/'); await setLanguage(page, 'en'); await openEditor(page);
  await page.getByLabel('Song title', { exact: true }).fill('Waiting');
  await page.getByLabel('Score text', { exact: true }).fill('/SD/');
  await page.getByRole('button', { name: 'Preview score' }).click();
  await page.getByRole('button', { name: 'Start waiting practice' }).click();
  await expect(page.locator('#playback .playback-controls')).toBeHidden();
  await expect(page.locator('#playback button:visible')).toHaveCount(0);
  await expect(page.locator('#event-hints')).toContainText('Current: S');
  await page.locator('[data-note="S"]').click();
  await expect(page.locator('#event-hints')).toContainText('Current: D');
  await page.keyboard.press('d');
  await expect(page.locator('#playback-phase')).toHaveText('Practice complete');
  await page.locator('#tab-library').click();
  await page.getByRole('button', { name: 'Start waiting practice' }).click();
  await page.locator('#tab-library').click();
  await page.locator('#tab-perform').click();
  await expect(page.locator('#playback-phase')).toContainText('Paused');
  await page.keyboard.press('f');
  await expect(page.locator('#event-hints')).toContainText('Incorrect');
  await setLanguage(page, 'zh');
  await expect(page.locator('#playback-phase')).toContainText('已暂停');
  await page.keyboard.press('f');
  await expect(page.locator('#event-hints')).toContainText('错按');
});

test('score highlights the pending group and event through repeats, pauses and completion', async ({ page }) => {
  await page.goto('/'); await setLanguage(page, 'en'); await openEditor(page);
  await page.getByLabel('Song title', { exact: true }).fill('Group hints');
  await page.getByLabel('Score text', { exact: true }).fill('/SS D/\n/(SQ)F/');
  await page.getByRole('button', { name: 'Preview score' }).click();
  await page.getByRole('button', { name: 'Start waiting practice' }).click();
  const group = page.locator('#nearby-score .waiting-group');
  const event = page.locator('#nearby-score [aria-current="true"]');
  await expect(group).toHaveText('SS'); await expect(event).toHaveText('S');
  await page.keyboard.press('s');
  await expect(group.locator('span').nth(1)).toHaveAttribute('aria-current', 'true');
  await page.locator('#tab-library').click();
  await page.locator('#tab-perform').click();
  await expect(group).toHaveText('SS');
  await page.keyboard.press('s'); await expect(group).toHaveText('D');
  await page.keyboard.press('d'); await expect(group).toHaveText('(SQ)F');
  await expect(event).toHaveText('(SQ)');
  await page.keyboard.down('s'); await page.keyboard.press('q'); await page.keyboard.up('s');
  await expect(event).toHaveText('F');
  await page.keyboard.press('f'); await expect(group).toHaveCount(0);
  await page.locator('#tab-library').click();
  await page.getByRole('button', { name: 'Start waiting practice' }).click();
  await expect(group).toHaveText('SS');
});

test('automatic playback keeps its controls without a practice entry and restores them after practice', async ({ page }) => {
  await page.goto('/'); await setLanguage(page, 'en'); await openEditor(page);
  await page.getByLabel('Song title', { exact: true }).fill('Modes');
  await page.getByLabel('Score text', { exact: true }).fill('/S D/');
  await page.getByRole('button', { name: 'Preview score' }).click();
  await page.getByRole('button', { name: 'Start waiting practice' }).click();
  await expect(page.locator('#playback .playback-controls')).toBeHidden();
  await page.locator('#tab-library').click();
  await page.getByRole('button', { name: 'Auto play', exact: true }).click();
  await expect(page.locator('#playback .playback-controls')).toBeVisible();
  await expect(page.locator('#playback-rate')).toBeVisible();
  await expect(page.locator('#playback').getByRole('button', { name: 'Start waiting practice' })).toHaveCount(0);
});


test('bass tolerance accepts Q and XQ and preserves missing and extra bass feedback', () => {
  const q = session('/(ZQ)/', true).key('Q', true, 0);
  expect(q.snapshot).toMatchObject({ phase: 'ended', bassErrors: { missing: ['Z'], extra: [] } });
  const { key, practice } = session('/(ZQ)/', true);
  key('X', true, 0); key('X', false, 1);
  practice.dispatch({ type: 'tick', now: 10000 });
  const result = key('Q', true, 10001);
  expect(result.snapshot).toMatchObject({ phase: 'ended', bassErrors: { missing: ['Z'], extra: ['X'] } });
  expect(practice.dispatch({ type: 'tick', now: 20000 }).snapshot.bassErrors).toEqual(result.snapshot.bassErrors);
  expect(result.outputs.map(output => output.note)).toEqual(['Q']);
});

test('ZW and extra high W fail before completion; complete chords immediately release the event', () => {
  for (const keys of ['ZW', 'ZWQ']) {
    const { key } = session('/(ZQ)/', true);
    let result;
    for (const [i, note] of [...keys].entries()) result = key(note, true, i);
    expect(result!.snapshot).toMatchObject({ completed: 0, feedback: 'release' });
  }
  const { key } = session('/(ZQ)W/', true);
  key('Z', true, 0);
  expect(key('Q', true, 1).snapshot.completed).toBe(1);
  expect(key('W', true, 2).snapshot.phase).toBe('ended');
});

for (const elapsed of [99, 100, 101]) test(`mixed chord tolerance window at ${elapsed} ms`, () => {
  const { key } = session('/(ZQS)/', true);
  key('Z', true, 0); key('Q', true, 1000);
  expect(key('S', true, 1000 + elapsed).snapshot.completed).toBe(elapsed <= 100 ? 1 : 0);
});

test('disabled tolerance and pure bass events remain strict', () => {
  expect(session('/(ZQ)/').key('Q', true, 0).snapshot.completed).toBe(0);
  for (const text of ['/Z/', '/(ZX)/']) {
    const { key } = session(text, true);
    expect(key('C', true, 0).snapshot).toMatchObject({ completed: 0, feedback: 'release' });
  }
  const { key } = session('/(ZX)/', true);
  key('Z', true, 0);
  expect(key('X', true, 200).snapshot.phase).toBe('ended');
});

test('UI toggle persists and shows bilingual bass errors through real practice input', async ({ page }) => {
  await page.goto('/'); await setLanguage(page, 'en'); await openEditor(page);
  await page.getByLabel('Song title', { exact: true }).fill('Bass');
  await page.getByLabel('Score text', { exact: true }).fill('/(ZQ)/(ZQ)/(ZQ)/');
  await page.getByRole('button', { name: 'Preview score' }).click();
  await page.getByRole('button', { name: 'Start waiting practice' }).click();
  const toggle = page.getByRole('checkbox', { name: /Bass tolerance/ });
  await expect(toggle).not.toBeChecked();
  await toggle.check(); await page.keyboard.press('q');
  await expect(page.locator('#event-hints')).toContainText('1/3');
  await expect(page.locator('#bass-errors')).toContainText('Missing: Z');
  await page.keyboard.press('x'); await page.waitForTimeout(150); await page.keyboard.press('q');
  await expect(page.locator('#event-hints')).toContainText('2/3');
  await expect(page.locator('#bass-errors')).toContainText('Extra: X');
  await toggle.uncheck(); await page.keyboard.press('q');
  await expect(page.locator('#event-hints')).toContainText('2/3');
  await setLanguage(page, 'zh');
  await expect(page.getByRole('checkbox', { name: /低音容错：关闭/ })).not.toBeChecked();
  await page.getByRole('checkbox', { name: /低音容错/ }).check();
  await page.keyboard.press('q');
  await expect(page.locator('#bass-errors')).toContainText('低音错误');
  await page.reload(); await openEditor(page);
  await page.getByLabel('歌名', { exact: true }).fill('恢复');
  await page.getByLabel('谱文', { exact: true }).fill('/(ZQ)/');
  await page.getByRole('button', { name: '预览曲谱' }).click();
  await page.getByRole('button', { name: '开始等待练习' }).click();
  await expect(page.getByRole('checkbox', { name: /低音容错：开启/ })).toBeChecked();
});
