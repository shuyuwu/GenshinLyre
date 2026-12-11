import { setLanguage, openEditor } from './ui';
import { test, expect } from '@playwright/test';
import { prepareScore } from '../src/score';
import { createPlayback } from '../src/playback';

function session() {
  const result = prepareScore({ title: 'Song', originalBpm: 60, rawText: '/SD//(SQ)/' });
  if (!result.ok) throw new Error('Invalid fixture');
  return createPlayback(result.score);
}
test('delayed callbacks preserve target times and end at score duration', () => {
  const player = session();
  const start = player.dispatch({ type: 'start', now: 100 });
  expect(start.outputs.map(o => o.at)).toEqual([100, 600, 2100, 2100]);
  expect(player.dispatch({ type: 'tick', now: 690 }).snapshot.position).toBe(590);
  expect(player.dispatch({ type: 'tick', now: 3099 }).snapshot.phase).toBe('running');
  expect(player.dispatch({ type: 'tick', now: 3100 }).snapshot.phase).toBe('ended');
  expect(player.dispatch({ type: 'pause', now: 3200 }).snapshot.phase).toBe('ended');
  expect(player.dispatch({ type: 'resume', now: 3300 }).outputs).toEqual([]);
});
test('pause freezes time; resume, speed and restart invalidate old runs', () => {
  const player = session();
  const start = player.dispatch({ type: 'start', now: 0 });
  const paused = player.dispatch({ type: 'pause', now: 230 });
  expect(paused.cancel).toBe(start.snapshot.runId);
  expect(player.dispatch({ type: 'tick', now: 900 }).snapshot.position).toBe(230);
  const resume = player.dispatch({ type: 'resume', now: 1000 });
  expect(resume.outputs[0].at).toBe(1270);
  expect(resume.snapshot.runId).not.toBe(start.snapshot.runId);
  const speed = player.dispatch({ type: 'rate', now: 1010, rate: 0.5 });
  expect(speed.snapshot).toMatchObject({ phase: 'paused', position: 480, rate: 0.5 });
  expect(speed.cancel).toBe(resume.snapshot.runId);
  expect(player.dispatch({ type: 'resume', now: 2000 }).outputs[0].at).toBe(2520);
  expect(player.dispatch({ type: 'restart', now: 2100 }).snapshot.position).toBe(0);
});

test('confirm score, pause on blur, change speed and explicitly resume to finish in both languages', async ({ page }) => {
  await page.goto('/');
  await setLanguage(page, 'en');
  await openEditor(page);
  await page.getByLabel('Song title', { exact: true }).fill('Audition');
  await page.getByLabel('Score text', { exact: true }).fill('/SD//(SQ)/');
  await page.getByRole('button', { name: 'Preview score' }).click();
  await page.getByRole('button', { name: 'Confirm and listen' }).click();
  await expect(page.locator('#playback-phase')).toHaveText('Playing');
  await expect(page.locator('#event-hints')).toContainText('Current: D');
  await expect(page.locator('[data-note="D"]')).toHaveClass(/target-note/);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.locator('#playback-phase')).toContainText('Paused');
  const progress = await page.locator('#playback-progress').getAttribute('value');
  await page.waitForTimeout(150);
  expect(await page.locator('#playback-progress').getAttribute('value')).toBe(progress);
  await setLanguage(page, 'zh');
  await expect(page.locator('#playback-phase')).toContainText('已暂停');
  await page.getByRole('button', { name: '继续', exact: true }).click();
  await page.locator('#playback-rate').fill('150');
  await expect(page.locator('#playback-phase')).toContainText('已暂停');
  await expect(page.locator('#rate-value')).toHaveText('150%');
  await page.getByRole('button', { name: '重来', exact: true }).click();
  await expect(page.locator('#playback-phase')).toHaveText('试听结束', { timeout: 5000 });
});

test('browser audio cancels future notes while a triggered sample rings naturally', async ({ page }) => {
  await page.goto('/');
  const evidence = await page.evaluate(async () => {
    const { createBrowserSound } = await import('/src/sound.ts');
    const sound = createBrowserSound();
    await sound.initialize();
    // Observe the real audio graph at the platform boundary.
    const original = AudioBufferSourceNode.prototype.start;
    const stop = AudioBufferSourceNode.prototype.stop;
    const starts: number[] = []; const stops: number[] = [];
    let ended = false;
    let finish: () => void = () => {};
    const naturalEnd = new Promise<void>(resolve => { finish = resolve; });
    AudioBufferSourceNode.prototype.start = function(at = 0) { if (!starts.length) this.addEventListener('ended', () => { ended = true; finish(); }); starts.push(at); original.call(this, at); };
    AudioBufferSourceNode.prototype.stop = function(at = 0) { stops.push(at); stop.call(this, at); };
    sound.play({ note: 'S', runId: 'old', at: performance.now() });
    sound.play({ note: 'D', runId: 'old', at: performance.now() + 1000 });
    sound.cancel('old');
    await new Promise(resolve => setTimeout(resolve, 50));
    const ringingAfterCancel = !ended;
    await naturalEnd;
    AudioBufferSourceNode.prototype.start = original; AudioBufferSourceNode.prototype.stop = stop;
    return { starts, stops, ringingAfterCancel, ended };
  });
  expect(evidence.starts).toHaveLength(2);
  expect(evidence.starts[1] - evidence.starts[0]).toBeGreaterThan(0.9);
  expect(evidence.stops).toHaveLength(1);
  expect(evidence.ringingAfterCancel).toBe(true);
  expect(evidence.ended).toBe(true);
});


test('beat-start events play once across start, exact pause, rate and restart', () => {
  const result = prepareScore({ title: 'Starts', originalBpm: 60, rawText: '/S D F/' });
  if (!result.ok) throw new Error('Expected valid score');
  const player = createPlayback(result.score);
  player.dispatch({ type: 'rate', now: 0, rate: 0.5 });
  const start = player.dispatch({ type: 'start', now: 100 });
  expect(start.outputs.map(o => o.note)).toEqual(['S', 'D', 'F']);
  expect(start.outputs[0].at).toBe(100);
  player.dispatch({ type: 'pause', now: 100 });
  const resumed = player.dispatch({ type: 'resume', now: 200 });
  expect(resumed.outputs.map(o => o.note)).toEqual(['D', 'F']);
  player.dispatch({ type: 'rate', now: 200, rate: 1 });
  expect(player.dispatch({ type: 'resume', now: 300 }).outputs.map(o => o.note)).toEqual(['D', 'F']);
  expect(player.dispatch({ type: 'restart', now: 400 }).outputs[0]).toMatchObject({ note: 'S', at: 400 });
});

test('three groups preview and schedule real audio from the beat start', async ({ page }) => {
  await page.goto('/');
  await setLanguage(page, 'en');
  await openEditor(page);
  await expect(page.locator('#editor-intro')).toContainText('Groups share the beat equally');
  await page.getByLabel('Song title', { exact: true }).fill('Three groups');
  await page.getByLabel('Original BPM', { exact: true }).fill('60');
  await page.getByLabel('Score text', { exact: true }).fill('/S D F/');
  await page.getByRole('button', { name: 'Preview score' }).click();
  await expect(page.locator('#score-errors')).toHaveCount(0);
  await page.evaluate(() => {
    const original = AudioBufferSourceNode.prototype.start;
    const starts: number[] = [];
    AudioBufferSourceNode.prototype.start = function(at = 0) {
      starts.push(at);
      document.documentElement.dataset.audioStarts = JSON.stringify(starts);
      original.call(this, at);
    };
  });
  await page.getByRole('button', { name: 'Confirm and listen' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-audio-starts', /\[.+,.+,.+\]/);
  const starts = JSON.parse(await page.locator('html').getAttribute('data-audio-starts') ?? '[]') as number[];
  expect(starts).toHaveLength(3);
  expect(starts[1] - starts[0]).toBeCloseTo(1 / 3, 1);
  expect(starts[2] - starts[1]).toBeCloseTo(1 / 3, 1);
  await setLanguage(page, 'zh');
  await expect(page.locator('#editor-intro')).toContainText('各组平分一拍');
});

test('playback lines index normalized text while errors retain original input coordinates', () => {
  const result = prepareScore({ title: 'Lines', originalBpm: 60, rawText: '\n s \r\n \r\n/\r\n d\n' });
  if (!result.ok) throw new Error('Expected valid score');
  expect(result.score.normalizedText).toBe('/S/\n/\n/D/');
  expect(result.score.beats.map(beat => beat.line)).toEqual([1, 3]);
  const player = createPlayback(result.score);
  expect(player.dispatch({ type: 'start', now: 0 }).snapshot.line).toBe(1);
  expect(player.dispatch({ type: 'tick', now: 1000 }).snapshot.line).toBe(3);
  const invalid = prepareScore({ title: 'Lines', originalBpm: 60, rawText: '\n s \n\n /-/ ' });
  expect(invalid).toMatchObject({ ok: false, errors: [expect.objectContaining({ line: 4, column: 3 })] });
});

test('playing score displays normalized lines and highlights the next normalized line', async ({ page }) => {
  await page.goto('/');
  await setLanguage(page, 'en');
  await openEditor(page);
  await page.getByLabel('Song title', { exact: true }).fill('Normalized lines');
  const rawText = '\n s \n\n/\n d\n';
  await page.getByLabel('Score text', { exact: true }).fill(rawText);
  await page.getByRole('button', { name: 'Preview score' }).click();
  await page.getByRole('button', { name: 'Confirm and listen' }).click();
  await expect(page.locator('#nearby-score pre')).toHaveText(['/S/', '/', '/D/']);
  await expect(page.locator('#nearby-score .current-line')).toHaveText('/S/');
  await expect(page.locator('#nearby-score .current-line')).toHaveText('/D/');
  await expect(page.getByLabel('Score text', { exact: true })).toHaveValue(rawText);
});


test('playing event colors its occurrence while the line stays aligned with a separate bar', async ({ page }) => {
  await page.goto('/');
  await setLanguage(page, 'en');
  await openEditor(page);
  await page.getByLabel('Song title', { exact: true }).fill('Event colors');
  await page.getByLabel('Original BPM', { exact: true }).fill('20');
  await page.getByLabel('Score text', { exact: true }).fill('/(SQ) SQ//\n/S/');
  await page.getByRole('button', { name: 'Preview score' }).click();
  await page.getByRole('button', { name: 'Confirm and listen' }).click();
  const active = page.locator('#nearby-score .playing-event');
  await expect(active).toHaveText('(SQ)');
  const layout = await page.locator('#nearby-score').evaluate(host => {
    const current = host.querySelector('.current-line')!;
    const other = host.querySelector('pre:not(.current-line)')!;
    const start = (el: Element) => {
      const range = document.createRange(); range.selectNodeContents(el);
      return range.getClientRects()[0].left;
    };
    const bar = getComputedStyle(current, '::before');
    return { current: start(current), other: start(other), gap: -parseFloat(bar.left) - parseFloat(bar.width),
      normalColor: getComputedStyle(current).color,
      activeColor: getComputedStyle(current.querySelector('.playing-event')!).color };
  });
  expect(layout.current).toBe(layout.other);
  expect(layout.gap).toBeGreaterThanOrEqual(8);
  expect(layout.activeColor).not.toBe(layout.normalColor);
  await expect(active).toHaveText('S');
  await expect(active).toHaveText('Q');
  await expect(active).toHaveCount(0);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(active).toHaveCount(0);
});


test('score window shows at most three lines when playing, paused, ended and restarted', async ({ page }) => {
  await page.goto('/');
  await setLanguage(page, 'en');
  await openEditor(page);
  await page.getByLabel('Song title', { exact: true }).fill('Three-line window');
  await page.getByLabel('Original BPM', { exact: true }).fill('60');
  await page.getByLabel('Score text', { exact: true }).fill('/S/\n/D/\n/F/\n/G/\n/H/');
  await page.getByRole('button', { name: 'Preview score' }).click();
  await page.getByRole('button', { name: 'Confirm and listen' }).click();
  const lines = page.locator('#nearby-score pre');
  const current = page.locator('#nearby-score .current-line');
  await expect(lines).toHaveText(['/S/', '/D/', '/F/']);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(lines).toHaveText(['/S/', '/D/', '/F/']);
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(current).toHaveText('/F/');
  await expect(lines).toHaveText(['/D/', '/F/', '/G/']);
  await expect(current).toHaveText('/H/');
  await expect(lines).toHaveText(['/F/', '/G/', '/H/']);
  await expect(page.locator('#playback-phase')).toHaveText('Finished');
  await expect(lines).toHaveText(['/F/', '/G/', '/H/']);
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(lines).toHaveText(['/S/', '/D/', '/F/']);
  await expect(current).toHaveText('/S/');
});
