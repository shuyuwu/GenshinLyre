import { setLanguage } from './ui';
import { test, expect } from '@playwright/test';
test('open and play physical positions and virtual keys without selecting a score', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-note]')).toHaveCount(21);
  await page.getByRole('button', { name: /启用声音|Enable audio/ }).click();
  await expect(page.getByRole('status')).toContainText(/就绪|Ready/);
  await page.keyboard.down('a');
  await expect(page.locator('[data-note="A"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-note="A"]').click();
  await expect(page.locator('[data-note="A"]')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.up('a');
  await expect(page.locator('[data-note="A"]')).toHaveAttribute('aria-pressed', 'false');
});

test('failed samples show a bilingual retry and recover', async ({ page }) => {
  await page.route('**/*.mp3', route => route.abort());
  await page.goto('/');
  await page.getByRole('button', { name: /启用声音|Enable audio/ }).click();
  await expect(page.getByRole('status')).toContainText(/失败|failed/);
  await setLanguage(page, 'zh');
  await expect(page.getByRole('status')).toContainText('声音初始化失败');
  await page.unroute('**/*.mp3');
  await page.getByRole('button', { name: '重试加载声音' }).click();
  await expect(page.getByRole('status')).toContainText('音色就绪');
});

test('physical code, repeats, modifiers, editing and blur preserve the input lifecycle', async ({ page }) => {
  await page.goto('/');
  const a = page.locator('[data-note="A"]');
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', key: 'ф', shiftKey: true })));
  await expect(a).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(a).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', repeat: true })));
  await expect(a).toHaveAttribute('aria-pressed', 'false');
  for (const modifier of ['Control', 'Meta', 'Alt']) {
    await page.keyboard.down(modifier); await page.keyboard.press('a'); await page.keyboard.up(modifier);
    await expect(a).toHaveAttribute('aria-pressed', 'false');
  }
  await page.evaluate(() => { const editor = document.createElement('textarea'); document.body.append(editor); editor.focus(); });
  await page.keyboard.type('a');
  await expect(a).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('textarea').last()).toHaveValue('a');
});

test('native decoded samples produce nonzero audio, overlap and ring after release', async ({ page }) => {
  await page.addInitScript(() => {
    const Original = window.AudioContext;
    (window as any).audioEvidence = { notes: [], energy: 0, active: 0, peakActive: 0 };
    window.AudioContext = class extends Original {
      constructor() {
        super();
        const analyser = this.createAnalyser(); analyser.fftSize = 2048; analyser.connect(this.destination);
        const create = this.createBufferSource.bind(this);
        this.createBufferSource = () => {
          const source = create();
          source.connect(analyser);
          const start = source.start.bind(source);
          source.start = (...args: Parameters<AudioBufferSourceNode['start']>) => {
            (window as any).audioEvidence.notes.push(source.buffer?.duration);
            const evidence = (window as any).audioEvidence;
            evidence.active++; evidence.peakActive = Math.max(evidence.peakActive, evidence.active);
            source.addEventListener('ended', () => evidence.active--);
            start(...args);
          };
          return source;
        };
        setInterval(() => {
          const samples = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(samples);
          (window as any).audioEvidence.energy = Math.max(...samples.map(Math.abs));
        }, 10);
      }
    };
  });
  await page.goto('/');
  await page.getByRole('button', { name: /启用声音|Enable audio/ }).click();
  await expect(page.getByRole('status')).toContainText(/就绪|Ready/);
  await page.keyboard.down('a'); await page.keyboard.down('a'); await page.keyboard.down('s');
  await page.keyboard.up('a'); await page.keyboard.up('s');
  // A sustained sample after both releases proves release does not cut the audio.
  await page.waitForTimeout(120);
  await expect.poll(() => page.evaluate(() => (window as any).audioEvidence.energy)).toBeGreaterThan(0.0001);
  expect(await page.evaluate(() => (window as any).audioEvidence.peakActive)).toBe(2);
  const notes = await page.evaluate(() => (window as any).audioEvidence.notes);
  expect(notes).toHaveLength(2); expect(notes[0]).toBeGreaterThan(0.2);
});


test('cached page restoration keeps physical input available', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.down('a');
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await expect(page.locator('[data-note="A"]')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.up('a');
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await page.keyboard.down('a');
  await expect(page.locator('[data-note="A"]')).toHaveAttribute('aria-pressed', 'true');
});
