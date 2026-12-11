import { createLocalData } from './local-data';
import { createBrowserStorage } from './browser-storage';
import { mountScoreEditor } from './score-editor';
import './style.css';
import { rows } from './contracts';
import { createApplication, type AudioState } from './application';
import { createBrowserInput } from './input';
import { createBrowserSound } from './sound';
const copy = {
  zh: { eyebrow: '风物之诗 · 21 个音色', title: '风物之诗琴', subtitle: '让指尖，唤起风的旋律。', mode: '自由演奏', intro: '无需选曲。用键盘或鼠标，弹奏你的旋律。', enable: '启用声音', retry: '重试加载声音', locked: '点击启用声音，加载 21 个原声音色。', loading: '正在加载 21 个音色…', ready: '音色就绪 · 可以开始演奏', error: '声音初始化失败。请检查网络和音频设备，然后重试。', registers: ['高音', '中音', '低音'], tip: '按下发声，松开后琴声自然结束。支持同时按下多个琴键。', foot: '使用 QWERTY 物理键位 · Shift 不改变音高 · Ctrl / ⌘ / Alt 组合键不演奏', language: '界面语言' },
  en: { eyebrow: 'WINDSONG · 21 NOTES', title: 'Windsong Lyre', subtitle: 'A little wind. A melody of your own.', mode: 'Free play', intro: 'No score needed. Play your melody with your keyboard or mouse.', enable: 'Enable audio', retry: 'Retry audio loading', locked: 'Enable audio to load all 21 original samples.', loading: 'Loading 21 samples…', ready: 'Ready · Play your melody', error: 'Audio initialization failed. Check your connection and audio device, then retry.', registers: ['High', 'Middle', 'Low'], tip: 'Press to play. Notes ring out naturally after release. Play several keys together.', foot: 'Physical QWERTY positions · Shift keeps the same note · Ctrl / ⌘ / Alt shortcuts stay silent', language: 'Language' },
};
const data = createLocalData(createBrowserStorage(), navigator.languages?.[0] ?? navigator.language);
let language = data.snapshot().preferences.language;
const root = document.querySelector<HTMLDivElement>('#app')!;
root.innerHTML = `<header><span class="brand">♧ <span id="brand"></span></span><select id="language"><option value="zh">简体中文</option><option value="en">English</option></select></header><main><div class="eyebrow">WINDSONG · 21 NOTES</div><h1></h1><p class="subtitle"></p><section><div class="section-heading"><div><h2></h2><p id="intro"></p></div><span class="badge">♪</span></div><div class="audio"><p role="status" aria-live="polite"></p><button id="enable"></button></div><div class="keyboard"></div><p class="tip"></p></section><section id="score-editor"></section><footer></footer></main>`;
const keyboard = root.querySelector('.keyboard')!;
rows.forEach((row, index) => {
  const group = document.createElement('div'); group.className = 'row';
  group.innerHTML = `<span class="register" data-register="${index}"></span>`;
  [...row].forEach((note, degree) => {
    const button = document.createElement('button');
    button.className = 'note'; button.dataset.note = note;
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = `<small>${degree + 1}${index === 0 ? '̇' : index === 2 ? '̣' : ''}</small><strong>${note}</strong>`;
    group.append(button);
  }); keyboard.append(group);
});
const select = root.querySelector<HTMLSelectElement>('#language')!;
select.value = language;
const enable = root.querySelector<HTMLButtonElement>('#enable')!;
function render(state: AudioState, held: ReadonlySet<string>) {
  const text = copy[language]; document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en'; document.title = text.title;
  root.querySelector('.eyebrow')!.textContent = text.eyebrow;
  root.querySelector('#brand')!.textContent = text.title;
  root.querySelector('h1')!.textContent = text.title;
  root.querySelector('.subtitle')!.textContent = text.subtitle;
  root.querySelector('h2')!.textContent = text.mode;
  root.querySelector('#intro')!.textContent = text.intro;
  root.querySelector('[role="status"]')!.textContent = text[state];
  enable.textContent = state === 'error' ? text.retry : text.enable;
  enable.hidden = state === 'ready'; enable.disabled = state === 'loading';
  select.setAttribute('aria-label', text.language);
  root.querySelector('.tip')!.textContent = text.tip;
  root.querySelector('footer')!.textContent = text.foot;
  root.querySelectorAll<HTMLElement>('[data-register]').forEach(label => { label.textContent = text.registers[Number(label.dataset.register)]; });
  root.querySelectorAll<HTMLButtonElement>('[data-note]').forEach(button => {
    button.setAttribute('aria-pressed', String(held.has(button.dataset.note!)));
  });
}
const input = createBrowserInput();
const app = createApplication(input, createBrowserSound(), render);
enable.onclick = () => { void app.initialize(); };
const editor = mountScoreEditor(root.querySelector<HTMLElement>('#score-editor')!, app.previewScore, language,
  score => { void app.selectScore(score, data.snapshot().preferences.rate); },
  score => { data.applySave(data.previewSave(score)); renderLibrary(); });
const libraryHost = document.createElement('section');
root.querySelector('main')!.insertBefore(libraryHost, root.querySelector('#score-editor'));
libraryHost.id = 'library';
libraryHost.innerHTML = `<h2 id="library-heading"></h2><p id="library-empty"></p><div id="saved-scores"></div><div class="preferences"><label><span id="preferred-rate-label"></span><input id="preferred-rate" type="range" min="25" max="150" step="5"><span id="preferred-rate-value"></span></label><label><input id="bass-tolerance" type="checkbox"><span id="bass-label"></span></label></div><p id="bass-help"></p><p id="save-status" aria-live="polite"></p>`;
function renderLibrary() {
  const { scores, preferences, status } = data.snapshot();
  const zh = language === 'zh';
  libraryHost.querySelector('#library-heading')!.textContent = zh ? '自定义曲库与偏好' : 'Custom library and preferences';
  const empty = libraryHost.querySelector<HTMLElement>('#library-empty')!;
  empty.hidden = scores.length > 0; empty.textContent = zh ? '预览有效曲谱后，可保存到此浏览器。' : 'Preview a valid score to save it in this browser.';
  const list = libraryHost.querySelector('#saved-scores')!; list.replaceChildren();
  for (const entry of scores) {
    const button = document.createElement('button');
    button.textContent = `${entry.score.title} · ${entry.score.originalBpm} BPM`;
    button.onclick = () => editor.showScore(entry.score);
    list.append(button);
  }
  libraryHost.querySelector('#preferred-rate-label')!.textContent = zh ? '速度倍率' : 'Playback speed';
  libraryHost.querySelector<HTMLInputElement>('#preferred-rate')!.value = String(Math.round(preferences.rate * 100));
  libraryHost.querySelector('#preferred-rate-value')!.textContent = `${Math.round(preferences.rate * 100)}%`;
  libraryHost.querySelector<HTMLInputElement>('#bass-tolerance')!.checked = preferences.bassTolerance;
  libraryHost.querySelector('#bass-label')!.textContent = zh ? '等待练习低音容错' : 'Bass tolerance for waiting practice';
  libraryHost.querySelector('#bass-help')!.textContent = zh ? '仅用于等待练习；练习模式尚未开放。' : 'For waiting practice only; practice modes are not available yet.';
  libraryHost.querySelector('#save-status')!.textContent = ({
    idle: zh ? '尚无已保存的数据' : 'No saved data yet',
    saved: zh ? '已保存到此浏览器' : 'Saved in this browser',
    unsaved: zh ? '尚未保存：写入失败，本次数据仍可使用。' : 'Not saved: writing failed. Your data is still available for this session.',
    'load-error': zh ? '载入失败：原有数据未被覆盖，本次更改尚未保存。' : 'Loading failed: existing data was preserved. Changes in this session are not saved.',
  })[status];
}
function saveRate(rate: number) {
  data.setPreferences({ ...data.snapshot().preferences, rate }); renderLibrary();
}
libraryHost.querySelector<HTMLInputElement>('#preferred-rate')!.oninput = event => {
  const rate = Number((event.target as HTMLInputElement).value) / 100;
  app.control({ type: 'rate', rate, now: performance.now() }); saveRate(rate);
};
libraryHost.querySelector<HTMLInputElement>('#bass-tolerance')!.onchange = event => {
  data.setPreferences({ ...data.snapshot().preferences, bassTolerance: (event.target as HTMLInputElement).checked }); renderLibrary();
};
renderLibrary();
select.onchange = () => { language = select.value === 'zh' ? 'zh' : 'en'; data.setPreferences({ ...data.snapshot().preferences, language }); app.refresh(); editor.setLanguage(language); renderLibrary(); };
keyboard.querySelectorAll<HTMLButtonElement>('[data-note]').forEach(button => {
  button.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault(); button.setPointerCapture(event.pointerId);
    app.virtual(button.dataset.note!, `pointer-${event.pointerId}`, true);
  });
  const release = (event: PointerEvent) => app.virtual(button.dataset.note!, `pointer-${event.pointerId}`, false);
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
  // Preserve native button activation for assistive technology and Enter/Space.
  button.addEventListener('click', event => {
    if (event.detail !== 0) return;
    app.virtual(button.dataset.note!, 'activation', true); app.virtual(button.dataset.note!, 'activation', false);
  });
});
window.addEventListener('pagehide', event => {
  if (event.persisted) { input.clear(); app.control({ type: 'pause', now: performance.now() }); } else app.dispose();
});

const playbackHost = document.createElement('section');
playbackHost.hidden = true; root.querySelector('main')!.insertBefore(playbackHost, root.querySelector('#score-editor'));
playbackHost.innerHTML = `<h2 id="playback-title"></h2><p id="playback-phase"></p><div class="playback-controls"><button id="pause-playback"></button><button id="resume-playback"></button><button id="restart-playback"></button><label><span id="rate-label"></span><input id="playback-rate" type="range" min="25" max="150" step="5" value="100"><output id="rate-value"></output></label></div><p id="event-hints"></p><progress id="playback-progress" max="1"></progress><div id="nearby-score"></div>`;
let playbackView: { snapshot: import('./playback').PlaybackSnapshot; score: import('./score').ValidScore } | undefined;
function renderPlayback() {
  if (!playbackView) return;
  const { snapshot: s, score } = playbackView;
  playbackHost.hidden = false;
  const zh = language === 'zh';
  playbackHost.querySelector('#playback-title')!.textContent = score.title;
  playbackHost.querySelector('#playback-phase')!.textContent = ({ idle: zh ? '未开始' : 'Idle', running: zh ? '正在试听' : 'Playing', paused: zh ? '已暂停 · 请主动继续' : 'Paused · Resume when ready', ended: zh ? '试听结束' : 'Finished' })[s.phase];
  const pause = playbackHost.querySelector<HTMLButtonElement>('#pause-playback')!;
  pause.textContent = zh ? '暂停' : 'Pause'; pause.disabled = s.phase !== 'running';
  const resume = playbackHost.querySelector<HTMLButtonElement>('#resume-playback')!;
  resume.textContent = zh ? '继续' : 'Resume'; resume.disabled = s.phase !== 'paused';
  playbackHost.querySelector('#restart-playback')!.textContent = zh ? '重来' : 'Restart';
  playbackHost.querySelector('#rate-label')!.textContent = zh ? '速度倍率' : 'Playback speed';
  playbackHost.querySelector<HTMLInputElement>('#playback-rate')!.value = String(s.rate * 100);
  playbackHost.querySelector('#rate-value')!.textContent = `${Math.round(s.rate * 100)}%`;
  playbackHost.querySelector('#event-hints')!.textContent = `${zh ? '当前' : 'Current'}: ${s.current.join('') || '—'} · ${zh ? '下一事件' : 'Next'}: ${s.next.join('') || '—'} · ${zh ? '拍' : 'Beat'} ${s.beat}`;
  playbackHost.querySelector<HTMLProgressElement>('#playback-progress')!.value = s.progress;
  const nearby = playbackHost.querySelector('#nearby-score')!; nearby.replaceChildren();
  const originalPosition = s.position * s.rate;
  const activeEvent = s.phase === 'running' ? [...score.events].reverse().find(event =>
    event.at <= originalPosition && event.beat === s.beat) : undefined;
  const lines = score.normalizedText.split('\n');
  const firstLine = Math.max(0, Math.min(s.line - 2, lines.length - 3));
  lines.forEach((line, i) => {
    if (i < firstLine || i >= firstLine + 3) return;
    const pre = document.createElement('pre');
    const events = score.events.filter(event => score.beats[event.beat - 1].line === i + 1);
    let offset = 0; let eventIndex = 0;
    for (const match of line.matchAll(/\([A-Z]+\)|[A-Z]/g)) {
      pre.append(line.slice(offset, match.index));
      const token = document.createElement('span'); token.textContent = match[0];
      token.classList.toggle('playing-event', events[eventIndex++]?.id === activeEvent?.id);
      pre.append(token); offset = match.index! + match[0].length;
    }
    pre.append(line.slice(offset));
    pre.classList.toggle('current-line', i + 1 === s.line); nearby.append(pre);
  });
  root.querySelectorAll<HTMLElement>('[data-note]').forEach(key => {
    key.classList.toggle('target-note', s.phase !== 'ended' && s.current.includes(key.dataset.note!));
    key.classList.toggle('next-note', s.phase !== 'ended' && s.next.includes(key.dataset.note!));
  });
}
app.onPlayback((snapshot, score) => { playbackView = { snapshot, score }; renderPlayback(); });
for (const type of ['pause', 'resume', 'restart'] as const) playbackHost.querySelector<HTMLButtonElement>(`#${type}-playback`)!.onclick = () => app.control({ type, now: performance.now() });
playbackHost.querySelector<HTMLInputElement>('#playback-rate')!.oninput = event => {
  const rate = Number((event.target as HTMLInputElement).value) / 100;
  app.control({ type: 'rate', rate, now: performance.now() }); saveRate(rate);
};
select.addEventListener('change', renderPlayback);
