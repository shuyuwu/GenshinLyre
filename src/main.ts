import { createLocalData } from './local-data';
import { createBrowserStorage } from './browser-storage';
import { mountScoreEditor } from './score-editor';
import { mountScoreBackup } from './score-backup';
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
let language: 'zh' | 'en' = 'en';
const root = document.querySelector<HTMLDivElement>('#app')!;
root.innerHTML = `<header><span class="brand">♧ <span id="brand"></span></span><nav aria-label="Navigation"><button id="tab-perform" data-view="perform" aria-current="page"></button><button id="tab-library" data-view="library"></button><button id="tab-settings" data-view="settings"></button></nav></header><main><div class="eyebrow"></div><h1></h1><p class="subtitle"></p><div id="view-perform"><section id="instrument"><div class="section-heading"><h2 id="instrument-heading"></h2><button id="enable"></button></div><p id="intro"></p><div class="audio"><p role="status" aria-live="polite"></p></div><div class="keyboard"></div><p class="tip"></p></section></div><div id="view-library" hidden><section id="library"><div class="section-heading"><h2 id="library-heading"></h2><button id="add-score" class="primary" aria-expanded="false" aria-controls="score-editor"></button></div><p id="library-empty"></p><ul id="saved-scores"></ul></section><section id="score-editor" hidden></section></div><div id="view-settings" hidden><section id="settings"><h2 id="settings-heading"></h2><label class="setting-row"><span id="language-label"></span><select id="language"><option value="zh">简体中文</option><option value="en">English</option></select></label><label class="setting-row"><span id="preferred-rate-label"></span><span class="rate-setting"><input id="preferred-rate" type="range" min="25" max="150" step="5"><span id="preferred-rate-value"></span></span></label></section></div><p id="save-status" aria-live="polite"></p><button id="retry-save" class="secondary" hidden></button><footer></footer></main>`;
type View = 'perform' | 'library' | 'settings';
let activeView: View = 'perform';
function showView(view: View) {
  const moveFocus = root.querySelector(`#view-${activeView}`)!.contains(document.activeElement);
  if (activeView === 'perform' && view !== 'perform') {
    app.leavePerformance();
  }
  activeView = view;
  for (const name of ['perform', 'library', 'settings'] as const) {
    root.querySelector<HTMLElement>(`#view-${name}`)!.hidden = name !== view;
    const button = root.querySelector(`[data-view="${name}"]`)!;
    if (name === view) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  }
  if (moveFocus) root.querySelector<HTMLButtonElement>(`#tab-${view}`)!.focus();
}
root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(button => {
  button.onclick = () => showView(button.dataset.view as View);
});
const editorHost = root.querySelector<HTMLElement>('#score-editor')!;
const addScore = root.querySelector<HTMLButtonElement>('#add-score')!;
let editingId: string | undefined;
let editPreview: import('./local-data').EditPreview | undefined;
let libraryFeedback = '';
addScore.onclick = () => {
  if (editingId) { editingId = undefined; editPreview = undefined; editor.setEditing(false); editor.clear(); editorHost.hidden = true; }
  deleteButton.hidden = true;
  editorHost.hidden = !editorHost.hidden;
  addScore.setAttribute('aria-expanded', String(!editorHost.hidden));
  if (!editorHost.hidden) editorHost.querySelector<HTMLInputElement>('#score-title')!.focus();
};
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
  root.querySelector('#instrument-heading')!.textContent = text.mode;
  const zh = language === 'zh';
  for (const [id, value] of [['tab-perform', zh ? '演奏' : 'Perform'], ['tab-library', zh ? '曲库' : 'Library'], ['tab-settings', zh ? '设置' : 'Settings'], ['add-score', zh ? '添加曲谱' : 'Add a score'], ['settings-heading', zh ? '设置' : 'Settings'], ['language-label', text.language]]) root.querySelector(`#${id}`)!.textContent = value;
  root.querySelector('nav')!.setAttribute('aria-label', zh ? '主导航' : 'Main navigation');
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
const input = createBrowserInput(() => activeView === 'perform');
const app = createApplication(input, createBrowserSound(), data, render);
language = app.dataSnapshot().preferences.language;
select.value = language;
app.refresh();
enable.onclick = () => { void app.initialize(); };
const editor = mountScoreEditor(root.querySelector<HTMLElement>('#score-editor')!, input => {
  if (editingId) { editPreview = app.previewEdit(editingId, input); return editPreview; }
  return app.previewScore(input);
}, language,
  score => { showView('perform'); void app.selectScore(score); },
  score => {
    if (editingId) {
      const applied = editPreview && app.applyEdit(editPreview);
      libraryFeedback = applied ? 'edited' : 'stale';
      if (applied) editor.showScore(app.dataSnapshot().scores.find(entry => entry.id === editingId)!.score);
      renderLibrary(); return;
    }
    const preview = app.previewSave(score);
    if (preview.duplicateTitle && !window.confirm(language === 'zh'
      ? `曲库中已有名为「${score.title}」的曲谱。是否另存副本？原有曲谱不会被覆盖。`
      : `A score named “${score.title}” already exists. Save a separate copy? The existing score will be kept.`)) return;
    app.applySave(preview, preview.duplicateTitle); renderLibrary();
  }, score => { showView('perform'); void app.selectScore(score, 'waiting'); });
const deleteButton = document.createElement('button');
deleteButton.id = 'delete-score'; deleteButton.hidden = true;
editor.setDeleteButton(deleteButton);
deleteButton.onclick = () => {
  if (!editingId) return;
  const preview = app.previewDelete(editingId);
  if (!window.confirm(language === 'zh' ? '确定删除这首自定义曲谱？' : 'Delete this custom score?')) return;
  const applied = app.applyDelete(preview);
  libraryFeedback = applied ? 'deleted' : 'stale';
  if (applied) {
    editingId = undefined; editPreview = undefined; editor.setEditing(false); editor.clear();
    editorHost.hidden = true; deleteButton.hidden = true; addScore.setAttribute('aria-expanded', 'false');
  }
  renderLibrary();
};
const feedback = document.createElement('p'); feedback.id = 'library-feedback'; feedback.setAttribute('role', 'status');
root.querySelector('#library')!.append(feedback);
const libraryHost = root.querySelector<HTMLElement>('#library')!;
const settingsHost = root.querySelector<HTMLElement>('#settings')!;
function renderLibrary() {
  backup?.refresh();
  const { scores, preferences, status } = app.dataSnapshot();
  const zh = language === 'zh';
  deleteButton.textContent = zh ? '删除曲谱' : 'Delete score';
  feedback.textContent = ({ edited: zh ? '曲谱变更已应用。' : 'Score changes applied.', deleted: zh ? '曲谱已删除。' : 'Score deleted.', stale: zh ? '数据已变更，请重新预览后确认。' : 'Data changed. Preview again before confirming.' } as Record<string, string>)[libraryFeedback] ?? '';
  libraryHost.querySelector('#library-heading')!.textContent = zh ? '我的曲谱' : 'My scores';
  const empty = libraryHost.querySelector<HTMLElement>('#library-empty')!;
  empty.hidden = scores.length > 0; empty.textContent = zh ? '还没有保存的曲谱。添加一首，开始你的演奏。' : 'No saved scores yet. Add one to start playing.';
  const list = libraryHost.querySelector('#saved-scores')!; list.replaceChildren();
  for (const entry of scores) {
    const button = document.createElement('button');
    const item = document.createElement('li');
    const title = document.createElement('span'); title.className = 'saved-score-title'; title.textContent = entry.score.title;
    const bpm = document.createElement('span'); bpm.className = 'saved-score-bpm'; bpm.textContent = `${entry.score.originalBpm} BPM`;
    const separator = document.createElement('span'); separator.className = 'saved-score-separator'; separator.textContent = ' · ';
    button.append(title, separator, bpm);
    button.onclick = () => {
      editorHost.hidden = false; addScore.setAttribute('aria-expanded', 'true');
      editingId = entry.id; editPreview = undefined;
      editor.setEditing(true); deleteButton.hidden = false;
      editor.showScore(entry.score);
      editorHost.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    item.append(button); list.append(item);
  }
  settingsHost.querySelector('#preferred-rate-label')!.textContent = zh ? '默认速度倍率' : 'Default playback speed';
  settingsHost.querySelector<HTMLInputElement>('#preferred-rate')!.value = String(Math.round(preferences.rate * 100));
  settingsHost.querySelector('#preferred-rate-value')!.textContent = `${Math.round(preferences.rate * 100)}%`;
  root.querySelector('#save-status')!.textContent = ({
    idle: zh ? '尚无已保存的数据' : 'No saved data yet',
    saved: zh ? '已保存到此浏览器' : 'Saved in this browser',
    unsaved: zh ? '当前更改尚未保存：写入失败，可继续使用、重试保存或导出曲谱备份。' : 'Not saved: writing failed. Continue this session, retry saving or export a score backup.',
    'load-error': zh ? '载入失败：原有数据未被覆盖，本次更改尚未保存。无法安全迁移，请导出曲谱备份以保留本次更改。' : 'Loading failed: existing data was preserved. Changes in this session are not saved. Safe migration is unavailable; export a score backup to keep these changes.',
  })[status];
  const retry = root.querySelector<HTMLButtonElement>('#retry-save')!;
  retry.hidden = status !== 'unsaved';
  retry.textContent = zh ? '重试保存' : 'Retry saving';
  retry.onclick = () => { app.retrySave(); renderLibrary(); };
  root.querySelector('#save-status')!.classList.toggle('save-warning', status === 'unsaved' || status === 'load-error');
}
function saveRate(rate: number) {
  app.setPreferences({ rate }); renderLibrary();
}
function changeRate(event: Event) {
  const rate = Number((event.target as HTMLInputElement).value) / 100;
  app.control({ type: 'rate', rate, now: performance.now() }); saveRate(rate);
}
settingsHost.querySelector<HTMLInputElement>('#preferred-rate')!.oninput = changeRate;

const backupHost = document.createElement('div');
root.querySelector('#view-library')!.append(backupHost);
const backup = mountScoreBackup(backupHost, { snapshot: app.dataSnapshot, exportScores: app.exportScores, previewImport: app.previewImport, applyImport: app.applyImport }, language, renderLibrary);
renderLibrary();
select.onchange = () => { language = select.value === 'zh' ? 'zh' : 'en'; app.setPreferences({ language }); app.refresh(); editor.setLanguage(language); renderLibrary(); };
select.addEventListener('change', () => backup.setLanguage(language));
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
  if (event.persisted) { app.leavePerformance(); } else app.dispose();
});

const playbackHost = document.createElement('section');
playbackHost.id = 'playback';
playbackHost.hidden = true; root.querySelector('#view-perform')!.prepend(playbackHost);
playbackHost.innerHTML = `<h2 id="playback-title"></h2><p id="playback-phase"></p><div class="playback-controls"><button id="pause-playback"></button><button id="resume-playback"></button><button id="restart-playback"></button><label><span id="rate-label"></span><input id="playback-rate" type="range" min="25" max="150" step="5" value="100"><output id="rate-value"></output></label></div><label id="bass-setting"><input id="bass-tolerance" type="checkbox"><span id="bass-label"></span></label><p id="bass-errors" aria-live="polite"></p><p id="event-hints"></p><progress id="playback-progress" max="1"></progress><div id="nearby-score"></div>`;
let playbackView: { snapshot: import('./playback').PlaybackSnapshot; score: import('./score').ValidScore } | undefined;
function renderPlayback() {
  if (!playbackView) return;
  playbackHost.querySelector<HTMLElement>('#bass-setting')!.hidden = true;
  playbackHost.querySelector('#bass-errors')!.textContent = '';
  playbackHost.querySelector<HTMLElement>('.playback-controls')!.hidden = false;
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
app.onPlayback((snapshot, score) => { practiceView = undefined; playbackView = { snapshot, score }; renderPlayback(); });
for (const type of ['pause', 'resume', 'restart'] as const) playbackHost.querySelector<HTMLButtonElement>(`#${type}-playback`)!.onclick = () => app.control({ type, now: performance.now() });
playbackHost.querySelector<HTMLInputElement>('#playback-rate')!.oninput = changeRate;
select.addEventListener('change', renderPlayback);

let practiceView: import('./practice').PracticeSnapshot | undefined;
function renderPractice() {
  if (!practiceView) return;
  playbackHost.querySelector<HTMLElement>('.playback-controls')!.hidden = true;
  const s = practiceView; const zh = language === 'zh';
  playbackHost.querySelector<HTMLElement>('#bass-setting')!.hidden = false;
  playbackHost.querySelector<HTMLInputElement>('#bass-tolerance')!.checked = s.bassTolerance;
  playbackHost.querySelector('#bass-label')!.textContent = zh ? `低音容错：${s.bassTolerance ? '开启' : '关闭'}（仅等待练习混合和弦）` : `Bass tolerance: ${s.bassTolerance ? 'On' : 'Off'} (waiting practice, mixed chords only)`;
  playbackHost.querySelector('#bass-errors')!.textContent = s.bassErrors.missing.length || s.bassErrors.extra.length
    ? (zh ? `低音错误 · 缺失：${s.bassErrors.missing.join('') || '—'} · 多余：${s.bassErrors.extra.join('') || '—'}` : `Bass errors · Missing: ${s.bassErrors.missing.join('') || '—'} · Extra: ${s.bassErrors.extra.join('') || '—'}`) : '';

  playbackHost.querySelector('#playback-phase')!.textContent = ({ idle: zh ? '未开始' : 'Idle', running: zh ? '等待练习' : 'Waiting practice', paused: zh ? '已暂停 · 按琴键继续' : 'Paused · Play a key to continue', ended: zh ? '练习完成' : 'Practice complete' })[s.phase];
  playbackHost.querySelector('#event-hints')!.textContent = `${zh ? '当前' : 'Current'}: ${s.current.join('') || '—'} · ${zh ? '下一事件' : 'Next'}: ${s.next.join('') || '—'} · ${s.completed}/${s.total} · ${{ ready: zh ? '按当前琴键开始' : 'Play the current keys', correct: zh ? '正确' : 'Correct', wrong: zh ? '错按，请重试' : 'Incorrect, try again', release: zh ? '请松开本次全部琴键后重试' : 'Release all attempted keys to retry' }[s.feedback]}`;
  playbackHost.querySelector<HTMLButtonElement>('#pause-playback')!.disabled = s.phase !== 'running';
  playbackHost.querySelector<HTMLButtonElement>('#resume-playback')!.disabled = s.phase !== 'paused';
  playbackHost.querySelector<HTMLProgressElement>('#playback-progress')!.value = s.completed / s.total;
  root.querySelectorAll<HTMLElement>('[data-note]').forEach(key => {
    key.classList.toggle('target-note', s.current.includes(key.dataset.note!));
    key.classList.toggle('next-note', s.next.includes(key.dataset.note!));
  });
  if (playbackView) {
    const lines = playbackView.score.normalizedText.split('\n');
    const host = playbackHost.querySelector('#nearby-score')!; host.replaceChildren();
    const start = Math.max(0, Math.min(s.line - 2, lines.length - 3));
    const score = playbackView.score;
    const target = score.events[s.completed];
    lines.slice(start, start + 3).forEach((line, i) => {
      const lineNumber = start + i + 1;
      const events = score.events.filter(event => score.beats[event.beat - 1].line === lineNumber);
      const pre = document.createElement('pre');
      let offset = 0; let eventIndex = 0;
      for (const match of line.matchAll(/[^/\s]+/g)) {
        pre.append(line.slice(offset, match.index));
        const group = document.createElement('span');
        for (const eventMatch of match[0].matchAll(/\([A-Z]+\)|[A-Z]/g)) {
          const event = events[eventIndex++];
          const token = document.createElement('span'); token.textContent = eventMatch[0];
          if (target && event?.id === target.id) {
            group.classList.add('waiting-group'); token.classList.add('playing-event');
            token.setAttribute('aria-current', 'true');
          }
          group.append(token);
        }
        pre.append(group); offset = match.index! + match[0].length;
      }
      pre.append(line.slice(offset));
      pre.classList.toggle('current-line', lineNumber === s.line); host.append(pre);
    });
  }
}
app.onPractice(snapshot => { practiceView = snapshot; renderPractice(); });
select.addEventListener('change', () => { renderPractice(); });
renderPractice();

playbackHost.querySelector<HTMLInputElement>('#bass-tolerance')!.onchange = event => {
  const checkbox = event.target as HTMLInputElement;
  app.setPreferences({ bassTolerance: checkbox.checked }); renderLibrary(); checkbox.blur();
};
