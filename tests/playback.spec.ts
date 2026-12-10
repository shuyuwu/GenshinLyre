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
  expect(start.outputs.map(o => o.at)).toEqual([600, 660, 2600, 2600]);
  expect(player.dispatch({ type: 'tick', now: 690 }).snapshot.position).toBe(590);
  expect(player.dispatch({ type: 'tick', now: 3099 }).snapshot.phase).toBe('running');
  expect(player.dispatch({ type: 'tick', now: 3100 }).snapshot.phase).toBe('ended');
  expect(player.dispatch({ type: 'pause', now: 3200 }).snapshot.phase).toBe('ended');
  expect(player.dispatch({ type: 'resume', now: 3300 }).outputs).toEqual([]);
});
test('pause freezes time; resume, speed and restart invalidate old runs', () => {
  const player = session();
  const start = player.dispatch({ type: 'start', now: 0 });
  const paused = player.dispatch({ type: 'pause', now: 530 });
  expect(paused.cancel).toBe(start.snapshot.runId);
  expect(player.dispatch({ type: 'tick', now: 900 }).snapshot.position).toBe(530);
  const resume = player.dispatch({ type: 'resume', now: 1000 });
  expect(resume.outputs[0].at).toBe(1030);
  expect(resume.snapshot.runId).not.toBe(start.snapshot.runId);
  const speed = player.dispatch({ type: 'rate', now: 1010, rate: 0.5 });
  expect(speed.snapshot).toMatchObject({ phase: 'paused', position: 1080, rate: 0.5 });
  expect(speed.cancel).toBe(resume.snapshot.runId);
  expect(player.dispatch({ type: 'resume', now: 2000 }).outputs[0].at).toBe(2040);
  expect(player.dispatch({ type: 'restart', now: 2100 }).snapshot.position).toBe(0);
});

test('confirm score, pause on blur, change speed and explicitly resume to finish in both languages', async ({ page }) => {
  await page.goto('/');
  await page.locator('#language').selectOption('en');
  await page.getByLabel('Song title', { exact: true }).fill('Audition');
  await page.getByLabel('Score text', { exact: true }).fill('/SD//(SQ)/');
  await page.getByRole('button', { name: 'Preview score' }).click();
  await page.getByRole('button', { name: 'Confirm and listen' }).click();
  await expect(page.locator('#playback-phase')).toHaveText('Playing');
  await expect(page.locator('#event-hints')).toContainText('Current: S');
  await expect(page.locator('[data-note="S"]')).toHaveClass(/target-note/);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.locator('#playback-phase')).toContainText('Paused');
  const progress = await page.locator('#playback-progress').getAttribute('value');
  await page.waitForTimeout(150);
  expect(await page.locator('#playback-progress').getAttribute('value')).toBe(progress);
  await page.locator('#language').selectOption('zh');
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
