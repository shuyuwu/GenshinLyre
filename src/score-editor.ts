import exampleScoreText from '../assets/scores/yuan-you-hui/score.txt?raw';
import type { PreparedScore, ScoreErrorCode } from './score';
import type { ScoreInput } from './score';

type Language = 'zh' | 'en';
export const scoreEditorCopy = {
  en: { heading: 'Add score', intro: 'One beat per /…/. Parentheses play a chord; spaces separate groups. Groups share the beat equally; events share each group equally.', title: 'Song title', bpm: 'Original BPM', text: 'Score text', preview: 'Preview score', sample: 'Example score', normalized: 'Normalized score', valid: 'Valid score', beats: 'beats', events: 'events', example: 'Try',
    errors: { title: 'Enter a song title.', bpm: 'Original BPM must be an integer from 20 to 300.', empty: 'Add at least one playable event.', character: 'Unsupported character.', unpaired: 'Unpaired parentheses.', nested: 'Nested parentheses are not allowed.', chordWhitespace: 'Remove whitespace inside the chord.', emptyChord: 'A chord cannot be empty.', duplicate: 'Duplicate key in a chord.' } },
  zh: { heading: '添加曲谱', intro: '/…/ 表示一拍，括号表示和弦，空白分隔组；各组平分一拍，组内事件均分时间。', title: '歌名', bpm: '原速 BPM', text: '谱文', preview: '预览曲谱', sample: '示例曲谱', normalized: '整理后的曲谱', valid: '曲谱有效', beats: '拍', events: '个事件', example: '修正示例',
    errors: { title: '请输入去除首尾空白后非空的歌名。', bpm: '原速 BPM 必须为 20–300 的整数。', empty: '请至少添加一个可演奏事件。', character: '存在不支持的字符。', unpaired: '括号不配对。', nested: '不允许嵌套括号。', chordWhitespace: '请移除和弦括号内的空白。', emptyChord: '和弦不能为空。', duplicate: '和弦中存在重复音符键。' } },
} satisfies Record<Language, { heading: string; intro: string; title: string; bpm: string; text: string; preview: string; sample: string; normalized: string; valid: string; beats: string; events: string; example: string; errors: Record<ScoreErrorCode, string> }>;

export function mountScoreEditor(host: HTMLElement, preview: (input: ScoreInput) => PreparedScore, initialLanguage: Language, confirm?: (score: import('./score').ValidScore) => void, save?: (score: import('./score').ValidScore) => void, practice?: (score: import('./score').ValidScore) => void) {
  host.innerHTML = `<h2 id="editor-heading"></h2><p id="editor-intro"></p><form novalidate><div class="score-fields"><label><span id="title-label"></span><input id="score-title" type="text" required></label><label><span id="bpm-label"></span><input id="score-bpm" type="number" min="20" max="300" step="1" value="60" required></label></div><label><span id="text-label"></span><textarea id="score-text" rows="6" spellcheck="false" placeholder="/S D/&#10;/(SQ)D/"></textarea></label><div class="score-actions"><div class="score-preview-controls"><button id="preview-score" type="submit"></button></div><button id="example-score" type="button"></button></div></form><div id="score-preview" aria-live="polite"></div>`;
  const form = host.querySelector<HTMLFormElement>('form')!;
  const title = host.querySelector<HTMLInputElement>('#score-title')!;
  const bpm = host.querySelector<HTMLInputElement>('#score-bpm')!;
  const text = host.querySelector<HTMLTextAreaElement>('#score-text')!;
  const output = host.querySelector<HTMLDivElement>('#score-preview')!;
  let language = initialLanguage;
  let deleteButton: HTMLButtonElement | undefined;
  let editing = false;
  let result: PreparedScore | undefined;
  const render = () => {
    const t = scoreEditorCopy[language];
    host.querySelector<HTMLButtonElement>('#example-score')!.hidden = editing;
    for (const [id, value] of [['editor-heading', editing ? (language === 'zh' ? '编辑曲谱' : 'Edit score') : t.heading], ['editor-intro', t.intro], ['title-label', t.title], ['bpm-label', t.bpm], ['text-label', t.text], ['preview-score', t.preview], ['example-score', t.sample]]) host.querySelector(`#${id}`)!.textContent = value;
    if (deleteButton) host.querySelector('.score-actions')!.append(deleteButton);
    host.querySelector('#save-score')?.remove();
    output.replaceChildren();
    if (!result) return;
    if (result.ok) {
      const summary = document.createElement('p');
      summary.textContent = `${t.valid} · ${result.score.title} · ${result.score.originalBpm} BPM · ${result.score.beats.length} ${t.beats} · ${result.score.events.length} ${t.events}`;
      const resultBar = document.createElement('div'); resultBar.className = 'score-result-bar';
      resultBar.append(summary);
      output.append(resultBar);
      const actions = document.createElement('div'); actions.className = 'score-preview-actions';
      resultBar.append(actions);
      const perform = document.createElement('div'); perform.className = 'score-perform-actions';
      actions.append(perform);
      const play = document.createElement('button');
      play.id = 'confirm-score'; play.textContent = language === 'zh' ? '自动演奏' : 'Auto play';
      const score = result.score;
      play.onclick = () => confirm?.(score);
      perform.append(play);
      if (practice) {
        const button = document.createElement('button');
        button.className = 'secondary';
        button.textContent = language === 'zh' ? '开始等待练习' : 'Start waiting practice';
        button.onclick = () => practice(score); perform.append(button);
      }
      if (save) {
        const button = document.createElement('button');
        button.type = 'button';
        button.id = 'save-score'; button.textContent = editing ? (language === 'zh' ? '保存修改' : 'Save changes') : language === 'zh' ? '保存到曲库' : 'Save to library';
        button.onclick = () => save(score);
        host.querySelector('.score-preview-controls')!.append(button);
      }
    } else {
      const list = document.createElement('ul'); list.id = 'score-errors';
      for (const error of result.errors) {
        const item = document.createElement('li');
        const location = language === 'zh' ? `第 ${error.line} 行 · 第 ${error.beat} 拍 · 第 ${error.column} 列` : `Line ${error.line} · Beat ${error.beat} · Column ${error.column}`;
        item.textContent = `${location} — ${t.errors[error.code]} ${t.example}: ${error.params.example}`;
        list.append(item);
      }
      output.append(list);
    }
    const label = document.createElement('h3'); label.textContent = t.normalized;
    const normalized = document.createElement('pre'); normalized.id = 'normalized-score'; normalized.textContent = result.normalizedText;
    output.append(label, normalized);
  };
  form.onsubmit = event => {
    event.preventDefault();
    result = preview({ title: title.value, originalBpm: bpm.valueAsNumber, rawText: text.value });
    render();
  };
  host.querySelector<HTMLButtonElement>('#example-score')!.onclick = () => {
    title.value = '园游会';
    bpm.value = '120';
    text.value = exampleScoreText;
    result = undefined;
    render();
  };
  form.oninput = () => { result = undefined; render(); };
  render();
  return {
    setLanguage(value: Language) { language = value; render(); },
    setDeleteButton(button: HTMLButtonElement) { button.type = 'button'; deleteButton = button; render(); },
    setEditing(value: boolean) { editing = value; result = undefined; render(); },
    clear() { title.value = ''; bpm.value = '60'; text.value = ''; result = undefined; render(); },
    showScore(score: ScoreInput) {
      title.value = score.title; bpm.value = String(score.originalBpm); text.value = score.rawText;
      result = preview(score); render();
    },
  };
}
