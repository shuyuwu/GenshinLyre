import type { LocalData } from './application';
import type { ImportPreview, Language } from './local-data';
import { scoreEditorCopy } from './score-editor';

export function mountScoreBackup(host: HTMLElement, data: Pick<LocalData, 'snapshot' | 'exportScores' | 'previewImport' | 'applyImport'>, initialLanguage: Language, changed: () => void) {
  host.classList.add('score-backup');
  host.innerHTML = `<section aria-labelledby="export-heading"><h2 id="export-heading"></h2><p id="export-intro" class="backup-intro"></p><div class="backup-export-controls"><select id="export-selection"></select><button id="export-scores" class="secondary"></button></div></section><section aria-labelledby="import-heading"><h2 id="import-heading"></h2><p id="import-intro" class="backup-intro"></p><label class="backup-field"><span id="backup-file-label"></span><input id="backup-file" type="file" accept=".json,application/json"></label><label class="backup-field"><span id="backup-json-label"></span><textarea id="backup-json" rows="8" spellcheck="false"></textarea></label><button id="preview-import" class="primary"></button><div id="import-preview" aria-live="polite"></div></section>`;
  let language = initialLanguage;
  let preview: ImportPreview | undefined;
  let feedback: 'applied' | 'stale' | 'file' | undefined;
  const choices = new Map<number, string>();
  const source = host.querySelector<HTMLTextAreaElement>('#backup-json')!;
  const selection = host.querySelector<HTMLSelectElement>('#export-selection')!;
  const output = host.querySelector<HTMLElement>('#import-preview')!;
  const render = () => {
    const zh = language === 'zh';
    const previous = selection.value;
    selection.replaceChildren(new Option(zh ? '全部自定义曲谱' : 'All custom scores', ''));
    for (const entry of data.snapshot().scores) selection.add(new Option(`${entry.score.title} · ${entry.score.originalBpm} BPM`, entry.id));
    selection.value = previous;
    if (selection.selectedIndex < 0) selection.value = '';
    selection.setAttribute('aria-label', zh ? '导出范围' : 'Export selection');
    host.querySelector('#export-heading')!.textContent = zh ? '导出曲谱' : 'Export scores';
    host.querySelector('#import-heading')!.textContent = zh ? '导入曲谱' : 'Import scores';
    host.querySelector('#export-intro')!.textContent = zh ? '下载单首或全部自定义曲谱，留作备份。' : 'Download one or all custom scores as a backup.';
    host.querySelector('#import-intro')!.textContent = zh ? '选择备份文件或粘贴 JSON，预览确认后再导入。' : 'Choose a backup file or paste JSON, then preview before importing.';
    host.querySelector('#export-scores')!.textContent = zh ? '导出 JSON' : 'Export JSON';
    host.querySelector<HTMLButtonElement>('#export-scores')!.disabled = !data.snapshot().scores.length;
    host.querySelector('#backup-json-label')!.textContent = zh ? '备份 JSON（可修改后重新预览）' : 'Backup JSON (edit and preview again)';
    host.querySelector('#backup-file-label')!.textContent = zh ? '选择 JSON 文件' : 'Choose a JSON file';
    host.querySelector('#preview-import')!.textContent = zh ? '预览导入' : 'Preview import';
    output.replaceChildren();
    if (feedback) {
      const p = document.createElement('p');
      p.textContent = feedback === 'applied' ? (zh ? '导入已应用，请查看保存状态。' : 'Import applied. Check the save status.') : feedback === 'file' ? (zh ? '无法读取文件，请重试或粘贴 JSON。' : 'Cannot read file. Retry or paste JSON.') : (zh ? '数据已变更或覆盖选择冲突，请重新预览。' : 'Data changed or replacement choices conflict. Preview again.');
      output.append(p);
    }
    if (!preview) return;
    if (preview.error) {
      const p = document.createElement('p');
      p.textContent = ({ json: zh ? 'JSON 无法解析，请修正原输入。' : 'Invalid JSON. Correct the original input.', version: zh ? '不支持的备份版本。' : 'Unsupported backup version.', format: zh ? '格式错误：需要非空 scores 数组及歌名、数值 BPM、原始谱文。' : 'Invalid format: provide a nonempty scores array with title, numeric originalBpm and rawText.' })[preview.error];
      output.append(p); return;
    }
    preview.entries.forEach(({ prepared, candidates }, index) => {
      const article = document.createElement('article');
      const heading = document.createElement('h3'); heading.textContent = `${index + 1}. ${prepared.original.title} · ${prepared.original.originalBpm} BPM`; article.append(heading);
      const raw = document.createElement('pre'); raw.textContent = prepared.original.rawText; article.append(raw);
      const label = document.createElement('p'); label.textContent = scoreEditorCopy[language].normalized; article.append(label);
      const normalized = document.createElement('pre'); normalized.textContent = prepared.normalizedText; article.append(normalized);
      if (!prepared.ok) for (const error of prepared.errors) {
        const p = document.createElement('p');
        p.textContent = `${zh ? '行 / 拍 / 列' : 'Line / Beat / Column'} ${error.line} / ${error.beat} / ${error.column}: ${scoreEditorCopy[language].errors[error.code]} ${scoreEditorCopy[language].example}: ${error.params.example}`;
        article.append(p);
      }
      else {
        const p = document.createElement('p'); p.textContent = scoreEditorCopy[language].valid; article.append(p);
        const select = document.createElement('select'); select.setAttribute('aria-label', `${zh ? '导入方式' : 'Import action'} ${index + 1}`);
        select.add(new Option(zh ? '保留副本（新身份）' : 'Keep a copy (new identity)', ''));
        for (const id of candidates) {
          const existing = data.snapshot().scores.find(entry => entry.id === id);
          select.add(new Option(`${zh ? '覆盖' : 'Replace'}: ${existing?.score.title} · ${existing?.score.originalBpm} BPM · ${candidates.indexOf(id) + 1}`, id));
        }
        select.value = choices.get(index) ?? '';
        select.onchange = () => { if (select.value) choices.set(index, select.value); else choices.delete(index); };
        article.append(select);
      }
      output.append(article);
    });
    const apply = document.createElement('button'); apply.id = 'apply-import'; apply.className = 'primary'; apply.textContent = zh ? '确认导入整批' : 'Confirm batch import';
    apply.disabled = preview.entries.some(entry => !entry.prepared.ok);
    apply.onclick = () => {
      if (!preview) return;
      const applied = data.applyImport(preview, [...choices].map(([index, replaceId]) => ({ index, replaceId })));
      feedback = applied ? 'applied' : 'stale';
      if (applied) { preview = undefined; choices.clear(); changed(); }
      render();
    };
    output.append(apply);
  };
  source.oninput = () => { preview = undefined; feedback = undefined; choices.clear(); render(); };
  host.querySelector<HTMLButtonElement>('#preview-import')!.onclick = () => { preview = data.previewImport(source.value); choices.clear(); feedback = undefined; render(); };
  host.querySelector<HTMLInputElement>('#backup-file')!.onchange = async event => {
    const file = (event.target as HTMLInputElement).files?.[0]; if (!file) return;
    preview = undefined; choices.clear(); feedback = undefined;
    try { source.value = await file.text(); } catch { feedback = 'file'; }
    render();
  };
  host.querySelector<HTMLButtonElement>('#export-scores')!.onclick = () => {
    const blob = new Blob([data.exportScores(selection.value ? [selection.value] : undefined)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'genshin-lyre-scores.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  render();
  return { refresh: render, setLanguage(value: Language) { language = value; render(); } };
}
