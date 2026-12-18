# 实机走查记录（AC-4 / AC-12）

环境：Windows 10.0.26300，`npm run dev`（Next.js 15.4.5，端口 3000）+ 本地 FastAPI 后端（端口 8000，`python -m uvicorn app.main:app`），ego-browser（Chromium）真机访问 `http://localhost:3000/?tab=video&task=task-1780980955313-video-5nn6v3125`（已有项目「审计测试项目」）。

## 1. 需求一：左侧任务栏横条（AC-4）

在真实布局中读取 `getComputedStyle` 与 `clientWidth`/`scrollWidth`（折叠态，48px 导轨）：

| 项 | 浅色 | 深色 |
|---|---|---|
| `.taskbar-section` paddingLeft/Right | 3px / 3px（clientWidth 47） | 3px / 3px（clientWidth 47） |
| `.tabs-container` overflow-x / overflow-y | hidden / auto | hidden / hidden 互补 → scroll 不可横向滚动 |
| `.tabs-container` clientWidth vs scrollWidth | 41 vs 41（无溢出） | 36 vs 40（出现纵向滚动条时 40 仍被 `overflow-x: hidden` 裁掉，无横向滚动条） |
| `.taskbar-tab` 实测尺寸 | 41 × 40（min-width/min-height 40px 保留） | 40 × 40 |

结论：折叠态 47 − 2×3 = 41 ≥ 40，横向无溢出；出现纵向滚动条时 36 < 40 但 `overflow-x:hidden` + `.vertical-taskbar ::-webkit-scrollbar:horizontal{height:0}` 保证横向滚动条永不渲染（与方案 §2.1 的预期一致）。展开态由 `.vertical-taskbar.expanded .taskbar-section` 恢复 8px。

## 2. 需求二：AI 助手双形态（AC-12）

在同一真实页面上打开右下角「AI 助手」浮窗后逐项验证（DOM 与 `aria` 状态）：

| 检查项 | 结果 |
|---|---|
| 形态切换器位置 | 浮窗内唯一一个 `role="group"`，`aria-label="助手形态"`，两个 `button` 带 `aria-pressed`（非 tablist） |
| Agent 面空态 | `<h2>今天想做点什么？</h2>` + 副标题 + 3 枚胶囊（帮我剪一个 30 秒的短视频 / 给时间轴上的片段加字幕 / 检查当前时间轴有没有问题） |
| AI 对话面空态 | `<h2>今天想聊什么？</h2>` + 副标题 + 3 枚胶囊（帮我构思一个视频选题 / 这段文案怎么改更吸引人 / 给我推荐一个视频结构） |
| 切换行为 | 点击「AI 对话」后 `aria-pressed` 切为 true/false；再点「Agent 智能体」切回，`<h2>` 恢复为「今天想做点什么？」 |
| 胶囊只回填不发送 | 点「帮我剪一个 30 秒的短视频」后 `textarea[data-agent-input].value === '帮我剪一个 30 秒的短视频'` 且输入框获得焦点；无新消息发出（会话仍为空态） |
| 输入卡片工具行 | Agent 面底部出现：技能 / 团队 / YOLO / 更多 ▾；AI 对话面 `[data-agent-composer-tools]` 不存在；placeholder 在两面分别为「告诉 Agent 你要编辑什么...」/「输入消息... (Shift+Enter 换行)」 |
| 已有按钮契约 | 发送 / 清除 / 附件 / 上下文环的 `title`、`aria-label` 与 `data-testid` 全部保留（发送、添加文档、清空聊天记录、对话上下文已用 0%、创意构思、智能润色） |
| 「更多」菜单 | 打开后 `role="menu"` 在 `[data-agent-composer]` 卡片内部（`parentIsBody=false`，未 Portal to body），菜单项「压缩上下文」「新会话」；`aria-expanded=true` |
| 「更多」菜单 Esc | 按 Esc 后菜单关闭而浮窗仍打开（`dialogOpen=true`）——菜单捕获阶段 stopPropagation 生效 |
| 团队开关 | caps 已返回且含 `crew` 时渲染「团队」按钮，`aria-pressed` 跟随 `crew.enabled`（本次实测为 true）；写入走 `updateCategorySettings('agent_toolkit', { crew_enabled: Boolean(next) })` |

## 3. 截图说明

`ego-browser` 的 `page.screenshot()` 与 `page.cdp("Page.captureScreenshot")` 在所有页面（包括 `about:blank` 空白页）上均返回 `PageUnresponsiveError` / `CdpRequestTimeoutError`（15s 超时），属于该环境捕获通道问题而非本应用渲染问题；桌面级 `CopyFromScreen` 也只能截到前台其他窗口（ego 浏览器为无窗口句柄的后台实例）。因此本轮以「真实浏览器 DOM + computedStyle 断言」作为 AC-4 / AC-12 的走查记录，**无截图文件**。此缺口如实登记在 `spec.md` 的「实施过程发现的方案缺陷」与完成报告 issues 中，需在有可视浏览器的环境下补一张 Agent 面 / AI 对话面 / 浅深主题截图。

## 4. 冒烟：页面可用性

- `GET /` → 200；编辑器顶栏、左侧任务栏、文案面板、时间轴、右侧 AI 浮窗均正常渲染，控制台无来自本次改动的报错。
- 注意：本机 shell 环境变量 `NODE_ENV=production` 时 `npm run dev` 会报 `Module parse failed: @tailwind`（PostCSS 被跳过），需 `set NODE_ENV=development` 后再启动，属于既有环境问题（已记入 spec 缺陷第 10 条）。
