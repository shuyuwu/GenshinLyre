# 风物之诗琴 · Windsong Lyre

桌面浏览器风物之诗琴：21 个原声音色、实体 QWERTY 位置和鼠标琴键、曲谱校验预览，中英文界面。

在线使用：[风物之诗琴](https://shuyuwu.github.io/GenshinLyre/)。GitHub Pages 仅发布 `release` 分支：推送到该分支后，GitHub Actions 自动构建并更新网站。`main` 用于开发；发布时将确认好的版本合并到 `release` 并推送。手动部署也仅允许从 `release` 运行。

```sh
npm ci
npm run dev
```

打开终端显示的本地地址，点击“启用声音 / Enable audio”，等待音色就绪后演奏。音色失败可重试。高、中、低音分别为 QWERTYU、ASDFGHJ、ZXCVBNM；Shift 保留原音，Ctrl / Command / Alt 组合键及编辑区域不演奏。窗口失焦清理按住状态，需要重新按下。

在“粘贴曲谱 / Paste a score”填写歌名、20–300 的整数原速 BPM 和谱文，点击预览。原文保留在编辑区，整理结果逐行补齐 `/` 边界并统一大写；空白行不增拍，行内 `//` 保留空拍。括号表示和弦（如 `(SQ)`），空白分隔每拍任意数量的组，各组均分一拍，组内事件均分该组时间片，同组字母表示连奏（如 `SD`）。错误提示按原始输入定位行、行内拍和字符列，并给出修正示例。编辑后需重新预览。预览不需要启用声音。确认并试听后，播放区域展示整理后的曲谱并高亮当前行；空白行已移除，播放行号以整理后的谱文为准。

```sh
npm run typecheck
npm run build
npx playwright install chromium
npm test
```

测试通过浏览器界面验证键盘与鼠标来源、编辑及快捷键过滤、失焦、双语失败重试，以及真实 Web Audio 解码与非零音频信号、重叠发声和松开后的自然衰减。自动化信号检测不能代替人工实听；Windows/macOS Chrome/Edge 的设备实听尚需人工验收。

架构：`contracts.ts` 是无副作用的数据与能力契约；`application.ts` 注入输入、声音并维护展示状态；`input.ts`、`sound.ts` 分别实现浏览器能力；`main.ts` 创建实现并连接界面。`score-editor.ts` 显示结果并向应用层提交预览意图。`playback.ts` 按共享时间线调度自动演奏，支持暂停、继续、重来和调速。曲谱保存和练习会话在后续任务实现。

曲谱公开接口：`prepareScore({ title, originalBpm, rawText })` 返回结构化校验结果，只有成功结果包含可演奏曲谱。有效曲谱的 `normalizedText` 用于播放展示，`beats[].line` 是该文本中从 1 开始的行号；校验错误的行列仍指向原始输入。`timelineAt(score, rate, { start, end })` 使用含首尾、从 1 开始的整拍范围，返回相对选段起点的毫秒时间；倍率为 0.25–1.5、步长 0.05，无效配置抛出 `RangeError`。演奏内容标识 v1 保留拍／组／事件结构、规范化和弦键顺序，BPM 单独比较。

曲谱测试通过公开接口验证需求解析示例、错误定位、严格时间边界、规范化标识及配置错误；浏览器测试贯通原文编辑、预览及错误翻译。

音色来源与映射见 [素材说明](assets/audio/windsong-lyre/README.md)。
