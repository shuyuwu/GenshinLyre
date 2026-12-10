# 风物之诗琴 · Windsong Lyre

桌面浏览器自由演奏：21 个原声音色、实体 QWERTY 位置和鼠标琴键，中英文界面。

```sh
npm ci
npm run dev
```

打开终端显示的本地地址，点击“启用声音 / Enable audio”，等待音色就绪后演奏。音色失败可重试。高、中、低音分别为 QWERTYU、ASDFGHJ、ZXCVBNM；Shift 保留原音，Ctrl / Command / Alt 组合键及编辑区域不演奏。窗口失焦清理按住状态，需要重新按下。

```sh
npm run typecheck
npm run build
npx playwright install chromium
npm test
```

测试通过浏览器界面验证键盘与鼠标来源、编辑及快捷键过滤、失焦、双语失败重试，以及真实 Web Audio 解码与非零音频信号、重叠发声和松开后的自然衰减。自动化信号检测不能代替人工实听；Windows/macOS Chrome/Edge 的设备实听尚需人工验收。

架构：`contracts.ts` 是无副作用的数据与能力契约；`application.ts` 注入输入、声音并维护展示状态；`input.ts`、`sound.ts` 分别实现浏览器能力；`main.ts` 创建实现并连接界面。此次仅实现 issue #2，无曲谱或练习会话。

音色来源与映射见 [素材说明](assets/audio/windsong-lyre/README.md)。
