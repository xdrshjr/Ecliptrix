# 诊断报告：编辑器底部提示错位 + 浏览器面板挂载位置错误 + 浏览器记录不按项目隔离

> Bug 标识：`editor-footer-hint-browser-dock`
> 节点：Subtask #0（问题定位与分析，只诊断、不写修复代码、不提交）
> 诊断基线：`a963c56c`（2026-12-18）
> 涉及三个独立症状，同属编辑器外壳（workbench / browser workspace）交互层，故合并一份报告、分别给出根因与方案。

---

## 一、问题描述

用户在视频编辑界面提出三个问题：

1. **「脚本还没有生成到时间轴」提示显示在 Footer 下面，多出一个容器**
   当脚本已有分段（有预估时长）但时间轴为空时，编辑器底部会出现一条带关闭按钮的横幅；它出现在底部工具栏（Footer）的**下方**，额外占了一行，既不像 Toast 也不像浮动提示。期望：显示在整个软件界面的**右上方**，以浮动 Tip 形式出现，过一会儿自动消失。并希望「对应相关的这种提示」一并按此方式完善。
2. **点击 Footer 的「浏览器」按钮后，浏览器面板从上方区域展开，而不是锚定 Footer 向上弹出**
   期望：以底部 Footer（以及被点击的浏览器按钮）为基准**向上**弹出浏览器功能面板，类似 Windows 桌面任务栏菜单的向上弹出方式，并且用户可以把它再缩小（收起/折叠）。
3. **浏览器记录没有按项目隔离**
   在项目 A 里用 Agent 打开过的浏览器页面（标签页），切到项目 B 里再使用 Agent / 打开浏览器时，默认恢复了上一个项目用过的页面；期望不同项目之间互相隔离。

---

## 二、复现步骤

### 通用准备

1. 在仓库根目录启动开发环境：`npm run dev`（或从 `desktop/` 运行 `npm run dev` 启动 Electron 桌面端，桌面端才能验证浏览器原生视图）。
2. 浏览器访问 `http://localhost:3000`，在任务栏点「视频剪辑」（或直接进入唯一的 video 任务）→ 在项目列表里新建/打开一个项目，进入编辑器。

### 症状 1：提示出现在 Footer 下方

1. 在左侧脚本面板生成或手写至少 1 条脚本分段（`editorSegments.length > 0`），保证时间轴上没有任何片段（`clipCount === 0`）。
2. 保持该项目的 `sessionStorage` 中没有 `ecliptrix-hint-dismissed:<projectId>:script-not-on-timeline` 键（新开窗口或 DevTools 执行 `sessionStorage.clear()` 后刷新）。
3. 观察时间轴区域底部：
   - **期望**：提示不占用布局，只在右上角浮现、数秒后自动消失。
   - **实际**：在时间轴底栏（含「浏览器 / 脚本 / 素材 / 属性 / 助手 / 布局」按钮的 Footer）**下方**多出一条浅色横幅，带「知道了/关闭」按钮；打开 DevTools 检查 DOM，可在 `#ws-region-timeline` 根节点下看到该 `div[role="status"]` 是 `TrackContainer` 的**后续兄弟**。
4. 可作为一条即时判据（DevTools Console，在编辑器页面执行）：

   ```js
   const footer = document.querySelector('.ws-footer-tools');
   const hint = [...document.querySelectorAll('[role="status"]')].find(el => /脚本还没有生成到时间轴|script has not been laid/i.test(el.textContent));
   console.log('footer:', footer?.getBoundingClientRect(), 'hint:', hint?.getBoundingClientRect());
   ```

   实际输出中 `hint.top >= footer.bottom`（提示在 Footer 下面）；期望 `hint` 位于视口右上角（`top ≈ 16`、`right ≈ innerWidth - 16`）或直接以 Toast 形式出现。

### 症状 2：浏览器面板挂载位置 / 展开方向

1. 以上述方式进入编辑器（`EditorWorkbench` 已渲染）。
2. 点击底部 Footer 最左侧的「浏览器」按钮（`FooterToolbar` 的第一个按钮 `<BrowserFooterButton />`）。
3. 观察面板出现的位置：
   - **期望**：面板从 Footer/按钮上方**向上**弹出（底部边缘贴齐 Footer 上沿，类似任务栏弹出菜单），并带可收缩/折叠的控制。
   - **实际**：一个宽约 `clamp(480px, 46%, 920px)`、**占满「脚本 / 预览 / 素材」整块上区（`.ws-upper`）** 的 Docker 式侧栏从**左上角贴着任务栏右缘**展开（`top:0; bottom:0; left:0`），完全不是以 Footer 为基准向上弹出。
4. DevTools 判据：

   ```js
   const dock = document.querySelector('[data-browser-dock-root]');
   console.log('dock parent:', dock?.parentElement?.className, 'rect:', dock?.getBoundingClientRect(), 'footerTop:', document.querySelector('.ws-footer-tools')?.getBoundingClientRect().top);
   ```

   实际：`dock.parentElement.className === 'ws-upper'`，`dock.getBoundingClientRect().top === 0`，`dock.bottom` 约等于 `.ws-upper` 底部（远高于 footer 顶）。期望：`dock.parentElement` 为 Footer 按钮所在栏（或 body 上的 portal），`dock.bottom ≈ footer.top`。

### 症状 3：浏览器记录不按项目隔离

前置：桌面端（Electron）运行，浏览器工作台可用（`browser-workspace` 桥存在），已完成一次 Agent 浏览器授权。

1. 打开项目 A，让 Agent 使用浏览器（或手动点浏览器按钮打开若干 URL，例如 `https://example.com/a`、`https://example.org/b`），等 Agent 本轮运行结束后关闭 Dock。
2. 回到项目列表，打开项目 B，进入编辑器后点击「浏览器」。
3. **实际**：Dock 里直接恢复了项目 A 的页签（`https://example.com/a` 等），Agent 在项目 B 的新 run 里打开页面时会复用/显示项目 A 留下的页签；重启应用后依然如此。
4. 可观测的持久化文件证据：`%APPDATA%/Ecliptrix/browser-workspace/tabs-default.json`（开发环境为 `userData/browser-workspace/`）中保存了项目 A 的用户页签，文件名只有 profileId，没有项目维度。
5. 代码级判据（无需 GUI）：在仓库根目录搜索，浏览器工作台主进程、前端组件、渲染层 store 三个目录对 `project` 的引用为零：

   ```bat
   git grep -n -i "project" -- desktop/main/browserWorkspace src/components/browser src/lib/browserWorkspaceStore.ts
   ```

   实测：**0 命中**（见下节）。

---

## 三、根因分析

### 3.1 症状 1：提示横幅是时间轴面板里的普通流式子元素，排在 `TrackContainer`（含 Footer）之后

**证据 1 —— 提示块是 `TimelinePanel` 布局流中的最后一个普通子元素，位于 `TrackContainer` 之后**

`src/components/video/timeline/TimelinePanel.tsx:1582-1617`：

```tsx
1582      <TrackContainer
...
1597        footerLeading={footerLeading}
1598      />
1600      {/* audit #21: script has an estimated length but nothing is on the ... */}
1603      {scriptHasSegments && clipCount === 0 && showScriptHint && (
1604        <div
1605          className="flex items-center gap-2 px-3 py-1.5 text-xs bg-primary/10 text-primary border-b border-primary/20"
1606          role="status"
1607        >
1608          <span className="flex-1">{t.timeline.trackBar.scriptNotOnTimeline}</span>
1609          <button ... onClick={() => dismissScriptHint()} ...>{t.timeline.trackBar.dismissHint}</button>
1616        </div>
1617      )}
```

`TrackContainer` 自己把**底部工具栏（Footer）作为最后一个子元素**渲染出来，`src/components/video/timeline/TrackContainer.tsx:412-427`：

```tsx
412      {/* 底部轨道管理栏 */}
413      <div className="flex-shrink-0 h-8 bg-muted border-t border-border flex items-center justify-between px-4">
414        {/* 左端：工作台面板开关（footerLeading）+ 轨道信息 */}
415        <div className="flex items-center min-w-0">
416          {footerLeading && (
...
421          )}
```

即 DOM/布局顺序为：`TimelineToolbar → TimelineRuler → TrackContainer(… → 底部栏 Footer) → 提示横幅`。`TimelinePanel` 根节点是 `flex flex-col h-full`（`TimelinePanel.tsx:1555-1556`），所以该 `div` 作为普通块级流内容被排到 Footer 之下，形成「额外多出一个容器」。这就是用户看到的「显示到 Footer 下面」。

**证据 2 —— 项目已有标准的右上角自动消失 Toast 通道，却没有被该提示使用**

- `src/components/ui/ToastContainer.tsx:33` 把 Toast 容器固定在 `fixed top-4 right-4 z-[10002]`（即整个软件界面右上方）。
- `src/contexts/NotificationContext.tsx:62-107` 的 `showNotification / showInfo / showWarning ...` 支持自定义 `duration`；`src/components/ui/Toast.tsx:64-73` 在非确认类 Toast 上按 `duration` 自动关闭（默认 4000 ms）。
- `ToastContainer` 挂在根布局 `src/app/layout.tsx:32-38`（`NotificationProvider` 包裹全应用），任何编辑器子组件都能通过 `useNotification()` 使用。

提示的触发条件本身是有意为之的「一次性引导」（`TimelinePanel.tsx:197-214`，`sessionStorage`、按项目隔离的 `hintKey`），但它的**呈现载体选错了**：被实现成了内联布局横幅且排在最末，而不是右上角浮层。

**证据 3 —— 同类型的「内联提示容器」还有若干，是用户所说「对应相关的这种提示」的候选**

| 组件 | 位置 | 性质 |
| --- | --- | --- |
| `TimelinePanel` 脚本引导横幅 | `src/components/video/timeline/TimelinePanel.tsx:1603-1617` | 一次性引导，本应 Toast |
| 锁定提示 `EditLockNotice` | `src/components/video/workbench/InspectorPrimitives.tsx:52-56`；被 `InspectorPanel.tsx:143` 引用 | 上下文状态（面板内无害），可保留 |
| 效果面板状态条 | `src/components/video/effects/EffectsInspector.tsx:46,117,207`、`EffectsStudioModal.tsx:127-237` | 模态内/面板内联状态，非全局提示 |
| 代理输入提示 | `AgentComposer.tsx:324-331`（`role="status"`） | 输入框旁的内联提示，符合上下文 |
| 时间轴标注徽章 | `timeline/DropHintBadge.tsx:37-51`（portal 到 body，pointer 跟随） | 拖拽过程中的瞬态提示，已是浮动 |
| 轨道/工具栏的 hover tooltip | `timeline/PortalTooltip.tsx` | 悬停提示，已是 portal 浮动 |

结论：真正「错位」的是 `TimelinePanel` 这一条**占据布局流、且在 Footer 之下**的横幅；其余多为上下文内联状态，不应该也无必要改成右上角 Toast（改成浮动反而丢失上下文）。但「一次性、可自动消失的全局引导提示」这一类应统一走右上角 Toast 通道。

---

### 3.2 症状 2：`<BrowserDock />` 被挂在 `.ws-upper`（上区）内，CSS 绝对定位铺满上区

**证据 1 —— 挂载点**

`src/components/video/workbench/EditorWorkbench.tsx:92-125`：

```tsx
 92        <div ref={layout.mainRef} className="ws-main">
 93          <div className="ws-upper">
...
122            {/* Browser Dock: overlays the area above the timeline (spec §4.6.3); */}
124            <BrowserDock />
125          </div>
...
134          <section id={WORKBENCH_REGION_IDS.timeline} className="ws-timeline" ...>
```

`<BrowserDock />` 是 `.ws-upper` 的最后一个子元素；`.ws-upper` 就是「脚本 / 预览 / 素材」这一块（`editor-workbench.css:85-91`，`position: relative`）。

**证据 2 —— CSS 把 Dock 定位为「贴左缘、占满上区」**

`src/styles/browser-workspace.css:115-131`：

```css
.bw-dock {
  position: absolute;
  top: 0; bottom: 0; left: 0;
  z-index: 40;
  display: flex; flex-direction: column;
  width: var(--bw-dock-w, clamp(480px, 46%, 920px));
  ...
  animation: bw-dock-in 160ms ...;
}
```

`.bw-dock` 的定位父级即 `.ws-upper`。所以展开时它占满上区左侧、从 `top:0` 一直铺到时间轴上沿，**不是**以 Footer/按钮为基准向上弹出。

**证据 3 —— 这个挂载点是实施时对 spec 的刻意偏离（已知缺陷登记）**

`docs/plans/agent-browser-workspace/spec.md:970`（「实施过程发现的方案缺陷」第 2 条）原文记录：

> **Dock 挂载点**：spec §4.6.1 写 `.ws-main`，实现挂在 **`.ws-upper` 末尾**……`.ws-upper` 恰好是「脚本/预览/素材」那一块，与 spec「覆盖脚本/预览/素材区、时间轴仍可见」一致。

也就是说当前行为是「Dock = 上区侧栏」的旧设计选择；用户现在要求的交互是「Footer 锚定、向上弹出、可缩小」的类任务栏弹出面板，必须改动挂载位置与定位逻辑。

**证据 4 —— 同一 Footer 里已有「向上弹出、锚定按钮」的现成实现可复用**

`src/components/video/workbench/FooterToolbar.tsx:65-93` 的 `LayoutMenu`：

```tsx
 65 interface MenuPosition { left: number; bottom: number }
 88   setPosition({ left: rect.left, bottom: window.innerHeight - rect.top + MENU_GAP_PX });
```

它把菜单 portal 到 `<body>`，用 `position: fixed; left: 按钮 left; bottom: 视口高 - 按钮 top + gap` 实现「从按钮向上弹出」，并已在 `editor-workbench.css:297-301` 定义了 `.ws-footer-menu { position: fixed; z-index: 1100; }`。这正是「以 Footer 为基准向上弹出」的同款坐标算法。

**证据 5 —— 原生 WebContentsView 的边界/冻结/遮挡机制依赖占位 div 的几何，而不是 Dock 的固定挂载点**

- 真实页面是原生 `WebContentsView`，其位置由渲染层占位 `<div className="bw-viewport" data-browser-viewport>` 的 `getBoundingClientRect()` 推给主进程：`src/components/browser/BrowserViewport.tsx:84-92`、`useViewBounds.ts:31-85`，主进程 `desktop/main/browserWorkspace/viewHost.js:33-55` 的 `computeLayout`。
- 遮挡检测是**几何**的（`src/components/browser/occlusion.ts:19-38` `OCCLUDER_SELECTOR` / `computeOcclusion`），只要占位 div 真实可见、Dock 自身根节点带 `data-browser-dock-root` 被豁免，改挂载位置/改 CSS 不需要动主进程边界协议。
- 隐藏/最小化时必须让 `useViewBounds` 的 `active=false`（`useViewBounds.ts:50-53` 发 `null` 卸下原生视图），否则会出现「面板已收起但网页仍悬浮」的残影。这与现有 `useDockPhase`（`useDockLifecycle.ts:24-38`）的 `settled` 机制一致，收起态应作为「未展开（mounted=false / 不发 bounds）」处理。
- 另外 `BrowserDock` 的 `expanded` 状态只有「铺满宽度 / 默认宽度」两态（`BrowserWorkspaceSnapshot.expanded`，`browserWorkspaceStore.ts:28-30, 150-153`；按钮 `BrowserDock.tsx:87-92`），并没有用户所说的「再缩小」的折叠态；需要在 store 增加 collapsed/minimized 语义（或复用 `dockOpen` 配合一个 compact 尺寸）。

**证据 6 —— 现有测试锁定了旧的挂载/状态语义，实施时需同步更新**

- `src/components/browser/__tests__/BrowserDock.test.tsx` 断言 `role="complementary"` 与占位 div；`useDockLifecycle`/`useDockResize` 的宽度测试基于当前 CSS 宽度变量（`--bw-dock-w`）。
- `src/styles/browser-workspace.css:132` `.bw-dock[data-expanded] { width:100%; }`、`131` 的 `animation: bw-dock-in`（水平位移）在「向上弹出」语义下应改为纵向/菜单式动效。

---

### 3.3 症状 3：浏览器标签页持久化只按「Profile」分桶，完全没有「项目」维度

**证据 1 —— 主进程、渲染层、store 对 project 的引用为 0**

```
git grep -n -i "project" -- desktop/main/browserWorkspace src/components/browser src/lib/browserWorkspaceStore.ts
→ （0 命中）
```

同时 `src/types/browserWorkspace.ts` 的 `BrowserWorkspaceState` / `BrowserTabInfo` / `BrowserWorkspaceBridge` 也没有任何 `projectId` 字段（`src/types/browserWorkspace.ts:32-45, 108-123, 149-185`）。`BrowserWorkspaceProvider` 挂在应用根 `src/app/page.tsx:150`，不接收项目上下文；`EditorWorkbench` 也不接收 `projectId`（`EditorWorkbenchProps`，`EditorWorkbench.tsx:21-32`）。

**证据 2 —— 标签页持久化文件名只按 profileId**

`desktop/main/browserWorkspace/tabs.js:50-61`：

```js
50  const tabsFile = (id) => path.join(deps.dir, `tabs-${id}.json`)
...
54  function persistNow() {
55    if (!profileId) return
56    const user = [...tabs.values()].filter((t) => t.owner === 'user' && t.url).slice(0, MAX_PERSISTED)
57    writeJsonAtomic(tabsFile(profileId), { ... })
```

`mountProfile(nextProfileId)`（`tabs.js:273-293`）在应用启动时（`desktop/main/browserWorkspace/index.js:354`）与切换 profile（`workspaceApi.js:38`）时读回 `tabs-<profileId>.json` 并恢复休眠页签。文件里存的只有 `{ id, url, title, owner: 'user' }`，没有项目归属。

**证据 3 —— Agent 页签在 run 结束时「转正」为用户页签，然后被下一次持久化写入同一个文件**

`desktop/main/browserWorkspace/tabs.js:252-267`：

```js
252  /** Run-ended hook: agent tabs become the user's (spec D-BW2-6). */
253  function adoptRun(runId) {
...
256    for (const tab of tabs.values()) {
257      if (tab.owner !== 'agent' || tab.runId !== runId) continue
258      tab.owner = 'user'
259      tab.runId = undefined
...
265    persistSoon()
```

`releaseRunResources(runId)`（`desktop/main/browserWorkspace/index.js:177-186`）在 run 释放时调用 `tabs.adoptRun(runId)`。于是**项目 A 的 Agent 打开过的页面**在 run 结束后变成「用户页签」，1 秒后由 `persistSoon`→`persistNow` 写进 `tabs-default.json`；下次进入项目 B（同一 Electron 用户目录、同一 `default` profile、同一 `persist:wb-default` 分区）时 `mountProfile('default')` 会把这些页签原样恢复。这就是用户看到的「新项目默认打开了上一个项目 Agent 用过的浏览器记录」。

**证据 4 —— 项目上下文在编辑器链路中「到手就断」**

- 编辑器完整的 `projectId` 是有的：`VideoEditingInterface.tsx:169,178`（`projectId` prop）→ 传给了 `TimelinePanel`（`:2330`）、`CoverRenderHost`（`:2232`）等。
- Agent run 注册时也带了项目：`backend-services/basic-service/app/models/web_research_models.py:281-282`（`RunRequest.project_id: UUID | None`）、`run_registry.py:28,61`（`ResearchRun.project_id`），Next 端 `src/lib/server/researchRunClient.ts:57` 会上送 `project_id: this.options.projectId`。
- 但 `BrowserWorkspaceProvider`/`BrowserDock`/`browser:*` IPC 与主进程浏览器状态**完全没有接收**这个 `projectId`；`app/services/browser_workspace/service.py` 对 `run.project_id` 亦无任何引用（grep 无命中）。`EditorWorkbench` 也没有 `projectId` 入参（`EditorWorkbench.tsx:21-32`），`VideoEditorContainer.tsx:375-382` 把 `projectId` 传给了 `VideoEditingInterface`，但后者渲染 `<EditorWorkbench>` 时未传任何项目标识（`VideoEditingInterface.tsx:2236-2239`）。

**证据 5 —— Profile 与项目的语义冲突需要明确（避免误修）**

- Profile 是 spec 定义的「用户身份的登录容器」：`profiles.js:21-23` `partitionFor(id) => persist:wb-${id}`，一个用户一个 Electron session 分区，目的是**跨项目保留登录态（Cookie）**（spec §4.2.2）。用户所说的「浏览器记录」指的是**打开过的页面/标签页**（以及 Agent 的活动流），不是登录 Cookie。如果按项目切 profile 分区，会导致「每个项目重新登录」，与产品目标冲突。
- 因此在方案对比中应将「标签页记录按项目分桶」与「Cookie 登录态按 profile 保留」分开处理：前者隔离，后者仍共享（或作为可选方案单独评估）。

---

## 四、影响面（Impact Surface）

| 症状 | 直接影响用户 | 受影响功能/文件 | 严重度 |
| --- | --- | --- | --- |
| 1. 底部横幅位于 Footer 之下 | 所有「脚本已生成、时间轴为空」的新项目/新脚本用户；提示占据时间轴布局、挤压轨道区域且视觉上像故障容器 | `TimelinePanel.tsx:1603-1617`（内联横幅）；对比 `NotificationContext` / `ToastContainer`（右上角 Toast 通道） | P1（可见错位、重复出现、与软件提示风格不一致） |
| 2. 浏览器面板挂载/展开方向错误 | 桌面端所有使用浏览器工作台（Agent 浏览器）的用户；面板从上区左上角铺开、遮挡脚本/预览/素材区，不符合「Footer 向上弹出、可缩小」预期 | `EditorWorkbench.tsx:124`（挂载点）、`browser-workspace.css:115-136`（定位/动效）、`browserWorkspaceStore.ts`（expanded/尺寸状态）、`BrowserDock.tsx`、`EditorWorkbench.tsx:93-140` 布局；主进程 `viewHost.computeLayout` 仅依赖占位 div 几何，一般无需改 | P1（核心交互体验） |
| 3. 浏览器记录跨项目泄漏 | 所有在多个项目之间切换并使用 Agent 浏览器的用户；项目 B 默认恢复项目 A 的标签页，可能带入错误上下文/隐私痕迹；Agent 也可能复用旧标签 | `tabs.js:50-61, 252-267, 273-293`（持久化键/恢复/转正）、`index.js:177-186, 354`、`workspaceApi.js:38`、`profiles.js:21-23`（profile 分区）；类型 `src/types/browserWorkspace.ts`；`BrowserWorkspaceContext.tsx`；`page.tsx:150`；`EditorWorkbench.tsx` / `VideoEditingInterface.tsx` 的 projectId 透传 | P1（数据/上下文隔离缺陷） |

附带影响（实施时需回归）：

- `TimelinePanel.scriptHint.test.ts`（`src/components/video/timeline/__tests__/TimelinePanel.scriptHint.test.ts:1-109`）用源码切片守卫当前内联横幅的语义（`dismissScriptHint`、`role="status"`、关闭按钮、`scriptNotOnTimeline` 文案、按项目 sessionStorage 键、无 `createPortal`）。改成右上角浮层必须同步改测试，并保持「可关闭/自动消失/按项目一次性/不改文案与触发条件」的既有验收语义。
- `BrowserDock.test.tsx`、`BrowserFooterButton.test.tsx`、`useDockLifecycle` 相关测试、`occlusion.test.tsx`、`portalOccluders.test.ts`（新增 portal 必须带 `role` 或 `data-native-occluder`，棘轮 `KNOWN_UNMARKED` 只许减）。
- `desktop/main/browserWorkspace/control.test.js:146-215` 的 tabs 持久化用例，以及 `npm run test:browser`（纯 node）。
- `src/lib/__tests__/noDeadI18nKeys.test.ts` 的死键棘轮（`I18N_DEAD_CEILING = 113`，新增/删除 i18n 键受约束）。
- 桌面端 smoke / e2e（`desktop/scripts/browser-workspace-e2e.js`、`npm run test:browser:e2e`）中的 Dock 几何断言。
- 若为浏览器记录引入新的项目作用域存储：`%APPDATA%` 下 `userData/browser-workspace/tabs-*.json` 的旧文件需要有向后兼容的迁移/忽略策略（不破坏已有用户数据）。

---

## 五、候选修复方案对比

### 症状 1（提示错位）

| 方案 | 做法 | 侵入性 | 风险 | 工作量 | 说明 |
| --- | --- | --- | --- | --- | --- |
| A（推荐） | 把 `TimelinePanel` 内联横幅移除；在提示触发条件成立时通过 `useNotification().showInfo({ i18nKey: 'timeline.trackBar.scriptNotOnTimeline' }, 6000)` 发一条右上角 Toast（`ToastContainer` 已是 `fixed top-4 right-4` 且自动关闭）；`dismissScriptHint` 改为触发后写 sessionStorage 标记（自动消失即视为已展示，保留按项目一次性约束）。同步更新 `TimelinePanel.scriptHint.test.ts`。 | 中（改 1 个组件 + 1 个测试，删一小段 JSX） | 低：复用已有通知通道、定位/层级/自动消失/无障碍（`role="alert"`）已有；Toast 默认无「知道了」按钮，但可带 `onAction` 或依赖 6s 自动关闭 | 小（~0.5 天） | 符合用户「右上方浮动 Tip、过会儿自己消失」；`LocalizedText` 支持 `{ i18nKey }` 渲染时解析（`NotificationContext.tsx:11-14`），可随语言切换；删除 `dismissHint` 键时需同步 i18n 类型/死键基线（或保留但改为 Toast 的操作按钮文案）。 |
| B | 保留内联横幅，但 `createPortal` 到 `document.body`，`fixed top-4 right-4` 自定义浮层，8s 后自动隐藏 | 中 | 中：自己实现浮层需补 `role`/`data-native-occluder`（否则与浏览器原生视图遮挡机制冲突，`portalOccluders.test.ts` 会拦），并重新造一套自动消失/多语言 | 中 | 与已有 `NotificationContext` 重复；不推荐。 |
| C | 只调 DOM 顺序（把横幅移到 `TrackContainer` 之前） | 极小 | 低但不解决需求 | 极小 | 仍占布局流、不在右上角、不会自动消失，不满足用户要求。 |

**同时**：核查并统一「一次性全局引导」类提示（当前只有 `scriptNotOnTimeline` 属于此类）走 Toast；其余上下文内联状态（`EditLockNotice`、`AgentComposer` 提示、`EffectsInspector` 等）保持原样并在报告中登记豁免理由。

### 症状 2（浏览器面板位置/弹出方式）

| 方案 | 做法 | 侵入性 | 风险 | 工作量 | 说明 |
| --- | --- | --- | --- | --- | --- |
| A（推荐） | 将 `<BrowserDock />` 的定位从 `.ws-upper` 的绝对侧栏改为「锚定 Footer、向上弹出的浮层面板」：Dock 以 `position: fixed`（或 portal 到 `<body>` 的浮层）计算 `bottom = window.innerHeight - footerRect.top + gap`、`left = 按钮/Footer 左缘`，高度 `min(可用上沿, 视口上方空间)`；复刻 `FooterToolbar.LayoutMenu`（`FooterToolbar.tsx:83-93`）的 `getBoundingClientRect + bottom/left` 坐标算法，并在 `resize` 时重算；增加 `collapsed`（收起为 Footer 上方一条窄栏 / 最小化）状态，收起时对原生视图发 `setBounds(null)`。 | 中（改 `EditorWorkbench.tsx` 挂载、`browser-workspace.css` 定位与动效、`BrowserDock.tsx` 头部/折叠逻辑、`browserWorkspaceStore.ts` 增加 collapsed 状态；`useViewBounds`/主进程无需改） | 中：原生 `WebContentsView` 的矩形源自占位 div（`useViewBounds`→`viewHost.computeLayout`），只要占位 div 有正面积且在窗口内即工作；收起/关闭时必须确保 `showNative=false` 发 `null` 防止残影；需要补 `resize` 重算 + 遮挡测试；`@container bw-toolbar` 依赖 Dock 宽度，面板更窄时工具栏需按 640px 阈值收敛 | 中（1~1.5 天） | 完全符合用户「以 Footer/按钮为基准向上弹出、类似 Windows 任务栏菜单、可再缩小」；布局上不再遮挡脚本/预览/素材整区（浮层从底部升起，保留可收缩）；复用现成菜单坐标算法，风险可控。需同步更新 `BrowserDock.test.tsx` 与任何依赖 `.ws-upper` 挂载点的断言。 |
| B | 保持 `.ws-upper` 挂载，只改 CSS 为「底边贴齐时间轴顶部向上生长」（高度自适应内容并底部对齐） | 小 | 中：`.ws-upper` 的 `overflow` 与 DOM 顺序（Dock 在最后）能实现 `bottom:0` 贴时间轴上沿，但「以点击按钮为基准」的水平定位需要知道按钮 rect（`BrowserFooterButton` 需上报），且 Dock 与 Footer 之间隔了 `.ws-timeline` 上方的分割条，语义上仍是上区面板而非弹出菜单；不解决「用户可缩小」的交互模型 | 小~中 | 折中方案：改动小，但本质仍是上区面板「底对齐」，达不到 Windows 任务栏菜单的弹出感。 |
| C | 把 Dock 做成非模态底部抽屉（从屏幕底边向上滑出，覆盖时间轴） | 中 | 中：会遮住时间轴底栏本身（含浏览器按钮），除非留出 Footer；与「时间轴仍可见」的历史验收（spec §4.6.1）冲突 | 中 | 不推荐。 |

### 症状 3（浏览器记录按项目隔离）

| 方案 | 做法 | 侵入性 | 风险 | 工作量 | 说明 |
| --- | --- | --- | --- | --- | --- |
| A（推荐） | **标签页持久化按 `(profileId, projectId)` 分桶**：`tabsFile(profileId, projectId)` → `tabs-<profileId>-<projectId>.json`（projectId 做文件系统安全化/哈希，例如仅允许 `[A-Za-z0-9_-]`，否则用 sha1 前 16 位），旧 `tabs-<profileId>.json` 作为「无项目」桶兼容读取；新增 IPC `browser:set-project`（validator：字符串 ≤96 或 null），`workspaceApi.setProject(projectId)` → `tabs.mountProfileForProject(profiles.activeId(), projectId)`（先持久化当前桶、销毁当前视图、载入目标项目桶、无记录则新建空白页签）；渲染层 `BrowserWorkspaceContext` 新增 `setProjectScope(projectId)` 并在 `VideoEditingInterface` 挂载/`projectId` 变化时调用（`useEffect`）；Agent 侧 `browser_open` 通过 `run.project_id`（已在 `RunRequest`/`ResearchRun` 中存在）带入：可在 `browser.open` 传 `project_id` 或由主进程在 `open` 命令里按 run→project 映射（Next 的 `browserHeaders` 增一个 `x-project-id` 头，后端 `dispatch.open` 传 `project_id` 给驱动，驱动 `command` body 带 `project_id`；`actions.open`/`tabs.open` 用 `projectId` 选择/校验目标桶，避免 Agent 在项目 B 的 run 里把标签写进项目 A 桶）。`adoptRun` 的「转正」保留，但归属于发起该 run 的项目桶。 | 中高（主进程 `tabs.js/workspaceApi.js/index.js/bridge.js`、`src/types/browserWorkspace.ts`、`BrowserWorkspaceContext.tsx`、`VideoEditingInterface.tsx`、后端 `service.py/dispatch.py/driver.py` 可选传递；以及测试） | 中：①IPC 新方法与旧 preload 兼容（按方法检测，旧主进程缺方法时降级为现状而不是抛错——与 `onToggleDock`/`getBrowserProfile` 的既有约定一致）；②Agent run 的 project 归属需两端对齐（否则 Agent 打开仍落到当前用户桶，或跨桶）；③项目关闭回到项目列表时 projectId=null 的桶语义（建议回到「无项目」空桶或保留最后项目桶但不恢复别的项目）；④`tabs-<profile>.json` 旧文件兼容；⑤`control.test.js` 现有断言文件名 `tabs-default.json` 需要更新。 | 大（2~3 天，含测试） | 真正从根上解决：不同项目的用户页签、Agent 遗留页签互不可见；登录 Cookie 仍在 `persist:wb-<profile>` 分区内共享，符合 spec「per-user 登录态」。 |
| B | 轻量版：只在进入新项目时**清空/重置**页签（不持久化按项目恢复），即每次切换项目后 Dock 只剩一张空白页签 | 小（改 `workspaceApi.setProject`/`tabs.resetForProject` 即可，不需要分桶恢复） | 中：丢失同一项目内重启后恢复页签的便利（当前已有能力），且用户若期望「项目 A 回来还能看到原来的页签」会不满；但「不串项目」的目标达成 | 小（0.5 天） | 若产品只需要「不泄漏上一个项目」而不要求「同项目恢复」，这是最省事的修复；可作为方案 A 的降级版/第一阶段。 |
| C | 按项目切换 Electron `persist:` 分区（`persist:wb-<profile>-<project>`） | 中 | 高：**会丢掉跨项目登录态**——用户每换一个项目就要重新登录网站，与 spec §4.2.2（一个 profile 一套登录 Cookie）和用户核心旅程冲突；且 `profiles.js` 的 `partitionFor(id)` 是 cookie persister / hardening / loginSites 多处共享的约定，改动面大 | 很大（3~5 天+） | 不推荐，除非产品明确要求「项目之间连登录态也要隔离」。 |

---

## 六、推荐修复（Recommended Fix）与理由

### 症状 1：用右上角 Toast 替换 Footer 下方横幅

- **推荐方案 A**。
- **具体落点**：删除 `TimelinePanel.tsx:1603-1617` 的内联 `<div role="status">` 分支。在 `TimelinePanel` 中当 `scriptHasSegments && clipCount === 0 && showScriptHint` 首次成立时（`useEffect`，同一项目同一次会话只触发一次，触发后立即 `sessionStorage.setItem(hintKey,'1')` 或只保留标记使不再重复）调用 `useNotification().showInfo({ i18nKey: 'timeline.trackBar.scriptNotOnTimeline' }, 6000)`。右上角定位由根布局的 `ToastContainer`（`fixed top-4 right-4 z-[10002]`）提供，6 秒后自动消失（`Toast.tsx:64-73`）。
- **必须保持的既有语义**（防止回归）：
  1. 文案仍是 `t.timeline.trackBar.scriptNotOnTimeline`（中英各一条，不得改写触发理由）；
  2. 按项目、按会话一次性（`sessionStorage` 的 `ecliptrix-hint-dismissed:<projectId>:script-not-on-timeline`），换项目还会提示、同项目不重复骚扰；
  3. 屏幕阅读器仍能感知（Toast 自带 `role="alert"` + `aria-live="polite"`）；
  4. 更新 `src/components/video/timeline/__tests__/TimelinePanel.scriptHint.test.ts`：把「内联块含 `role="status"`/关闭按钮/`dismissScriptHint`」改为「触发后调用通知、文案 key 不变、不再渲染内联容器、保留 sessionStorage 键」；`dismissHint` 若不再渲染则同步处理 i18n 类型/死键棘轮（或保留其文案作为 Toast 的 `actionLabel` 关闭操作）。
- **理由**：用户明确要求「右上角浮动 Tip、过一会自动消失」；项目已有唯一的标准通道（`NotificationContext`/`ToastContainer`，全应用级、多语言、自动关闭、`role=alert`），零新建机制即可满足，改动面最小，且不破坏无障碍与按项目一次性约束。

### 症状 2：Dock 改为「Footer 锚定、向上弹出、可缩小」的浮层面板

- **推荐方案 A**。
- **具体落点**：
  1. 挂载：将 `<BrowserDock />` 从 `.ws-upper` 内（`EditorWorkbench.tsx:124`）移出，改成 portal 到 `<body>`（或挂在 `.ws-main` 的尾部），与 `LayoutMenu` 同款。为定位需要拿到 Footer 按钮的矩形：`BrowserFooterButton` 暴露 `data-browser-footer-anchor` 或在打开时把按钮 rect 上报给 `BrowserWorkspaceContext`/store（新增 `anchorRect`），或直接在 `BrowserDock` 内 `document.querySelector('.ws-footer-tools')` 取 Footer 顶边（不推荐依赖类名，优先 ref/回调）。
  2. 坐标：`left = 锚点按钮 left`（或 Footer 左缘），`bottom = window.innerHeight - footerRect.top + GAP`，`height = min(推荐高度如 560px, 视口上方可用高度 - 安全边距)`；监听 `window.resize` / `ResizeObserver` 重算；`max-width: min(920px, 100vw - 24px)`。
  3. 样式：`.bw-dock` 从 `position:absolute; top:0; bottom:0; left:0`（`browser-workspace.css:115-131`）改为 `position:fixed; z-index:1100`（与 `.ws-footer-menu` 同层），动效 `bw-dock-in/out` 由水平位移改为 `translateY(8px)` 向上弹出，圆角上缘；`[data-expanded]` 改为可选的最大高度/宽度，不再 `width:100%` 铺满上区。
  4. 「可缩小」：在 store 增加 `collapsed: boolean`（持久化到 `DOCK_PREFS_KEY`，`browserWorkspaceStore.ts:52-64` 已支持 `{width, expanded}`，加一个字段即可），Dock 头部按钮切换「展开 / 缩到最小条」；收起态只保留标题条（宽度同上、高度约 40px），且 `useViewBounds` 的 `active` 必须为 false（`BrowserViewport` 的 `live` 由 `settled && !!tab` 决定，收起态把 `settled` 置 false 或传 `live=false` 就会发 `setBounds(null)` 卸下原生视图，`useViewBounds.ts:50-53`），避免原生网页残影。
  5. 同步更新：`BrowserDock.test.tsx`（必要时新增「底部对齐/收起时卸载原生视图」用例）、`useDockLifecycle` 相关测试、任何断言 `.ws-upper` 挂载点的测试；`portalOccluders.test.ts` 的棘轮要求 portal 浮层带 `role`/`data-native-occluder`（Dock 根已有 `role="complementary"` 与 `data-browser-dock-root`，但该 selector 不含 `complementary`；如果 Dock 新浮层会盖到其他占位/原生视图需按几何复核）。
  6. 不需要改主进程 `viewHost.computeLayout`（它只看渲染层送来的 `dockRect` 与占位 div），但需要真机/受测环境验证：打开、展开、收起、最小化后原生视图不残影且 `setVisible(true)` 正常。
- **理由**：直接对应「以 Footer/按钮为基准、向上弹出、类 Windows 任务栏菜单、可缩小」的全部要求；复用同 Footer 内已验证的 `LayoutMenu` 向上弹出坐标算法（`FooterToolbar.tsx:83-93`）与 `.ws-footer-menu` 的 `position:fixed; z-index:1100` 约定（`editor-workbench.css:297-301`），侵入面局限于前端定位/状态层，不动主进程协议。方案 B 改动更小但本质仍是「上区面板底对齐」，不满足弹出菜单语义。

### 症状 3：浏览器标签页记录按项目隔离

- **推荐方案 A（标签页按 `(profileId, projectId)` 分桶持久化 + 项目作用域切换）**；若排期紧张，可先落 **方案 B（切换项目即重置页签为空白页）** 作为第一阶段，再把桶持久化补上。
- **具体落点骨架**（供 Subtask #1/#2 评审与实施）：
  1. `desktop/main/browserWorkspace/tabs.js`：`tabsFile(profileId, projectId)` 增加项目参数，做安全化（`projectId` 非 `[A-Za-z0-9_-]{1,64}` 时用 `sha1(projectId).slice(0,16)`），旧 `tabs-<profile>.json` 保留为 `projectId == null` 桶（兼容旧数据，不删除）；新增 `mountScope(profileId, projectId)`（现 `mountProfile` 改为它的特例）——先持久化旧桶→摧毁全部视图→加载目标桶→`persistSoon()`；`open` 时当前页签的归属项目即当前 scope；`adoptRun` 落在当前 scope 桶。
  2. `desktop/main/browserWorkspace/workspaceApi.js` + `bridge.js` + `preload/preload.js` + `src/types/browserWorkspace.ts`：新增可选 `setProjectScope(projectId: string | null)`（旧主进程/旧 bridge 缺此方法时按方法检测降级为现状，不抛错）；主进程保存 `activeProjectId`，同时给 Agent 命令（`controlServer` `/v1/commands` 的 `body.project_id`）提供校验：若命令携带 `project_id` 与当前 scope 不同，则不允许在错误桶打开页签（或按需在 `actions.open` 里先切桶/拒绝，返回明确错误码）。
  3. `src/contexts/BrowserWorkspaceContext.tsx`：新增 `useBrowserProjectScope(projectId)` 或在 Provider 上暴露 `setProjectScope`，由 `VideoEditingInterface` 在挂载/`projectId` 变化时调用（`useEffect`，`projectId ?? null`）；`BrowserWorkspaceProvider` 本身在 `page.tsx:150` 不动。项目退出回到项目列表时置 `null`（不恢复其他项目桶）。
  4. Agent 路径：`src/lib/video-editing-agent/tools/webToolAdapter.ts` 的 `browserHeaders`（`:182-187`）为 `/browser/*` 请求增加 `x-project-id: context.projectId`（仅当存在）；后端 `research_browser_router.py` / `browser_workspace/dispatch.py` / `service.py` / `driver.py` 将 `project_id` 透传到主进程 `command` body（`driver.command` 增加可选 `project_id`）。这是让「Agent 在项目 B 打开页面」与项目 B 桶一致的关键；既有的 `run.project_id`（`run_registry.py:28`）可作为兜底来源，避免前后端不一致。若该透传在评审时认为超出最小修复，可退一步：Agent 页签的桶由前端 `setProjectScope` 的当前 scope 决定（单机单用户、同一时刻只有一个编辑器），但需在 Subtask #1 明确登记该简化假设。
  5. 测试：`desktop/main/browserWorkspace/control.test.js` 增加「项目 A 的页签不出现在项目 B 的 mountScope」「`adoptRun` 后页签写回发起 run 的项目桶」「旧 `tabs-default.json` 仍可读」用例；更新现有 `tabs-default.json` 文件名断言（`:189,:210`）；前端 store/context 单测新增 scope 方法；`npm run test:browser` 全绿。
- **理由**：根因是「主进程标签页存储只按 profile 分桶、且 Agent 页签经 `adoptRun` 转正后写入同一文件」，按项目加一道作用域既保留 spec §4.2.2 的「per-profile 登录态（Cookie）」，又让「打开过的页面记录」按项目隔离；采用文件桶 + 显式 `setProjectScope` 而非按项目切 Electron 分区，避免迫使每个项目重新登录。方案 B 可作降级路径快速止血，但丢失同项目重启恢复页签的能力；方案 C（按项目 partition）与登录态持久化相冲突，不推荐。

---

## 附：本节点不做的事（约束）

- 不写修复代码、不改任何业务源码、不做 `git commit`（本节点只产出分析报告）。
- 以上行号均以基线 `a963c56c` 的盘面为准；实施节点改动前请重新核对行号。

---

## 评审补充：证据校核、反例与边界（Review Audit）

> 复核基线：`a963c56c`（`git rev-parse --short HEAD`）。以下逐条对原报告的证据链做交叉核对，并补齐原报告漏掉的边界与反例。

### R1 症状 1（Footer 下方提示横幅）

**证据复核（成立部分）**
- `TimelinePanel.tsx:1555-1561` 根节点确为 `timeline-panel relative flex flex-col h-full`；`TimelinePanel.tsx:1582-1598` 渲染 `<TrackContainer … footerLeading={footerLeading} />`，随后 `:1603-1617` 才是内联 `role="status"` 横幅 → DOM 流顺序确为 `TrackContainer(含底部栏) → 横幅`，横幅落在 Footer 之下，证据链成立。
- `TrackContainer.tsx:412-491` 的底部管理栏是 `TrackContainer` 最后一个子元素（`:413` 起 `flex-shrink-0 h-8 …`，`:491` 闭合），证实「Footer 在 TrackContainer 内，横幅是其后兄弟」。
- 通知通道证据复核：`ToastContainer.tsx:33` `fixed top-4 right-4 z-[10002]`；`Toast.tsx:154-155` `role="alert" aria-live="polite"`；`Toast.tsx:64-73` 非 confirm 类按 `duration` 自动关闭；`LocalizedText` 支持 `{ i18nKey }`（`NotificationContext.tsx:11-14`）、`resolveI18nKey` 按点路径解析（`resolveI18nKey.ts:12-45`），故 `{ i18nKey: 'timeline.trackBar.scriptNotOnTimeline' }` 可随语言切换。

**反例 / 原报告遗漏的硬约束（必须修正原方案 A 的细节）**
1. **`showInfo` 没有 action 参数。** 原报告方案 A 写「`showInfo({ i18nKey: … }, 6000)` … 可带 `onAction`」——实际 `showInfo(message, duration?)`（`NotificationContext.tsx:101-103`）没有 action 形参；只有 `showNotification(message, type, duration, action)`（`:37,62-67`）接收 `{ actionLabel, onAction }`，且 `NotificationContext.tsx:84-86` 要求 `action?.onAction` 为真才把 `actionLabel/onAction` 塞进 `ToastItem`。因此：
   - 若保留「知道了」按钮：必须改用
     `showNotification({ i18nKey: 'timeline.trackBar.scriptNotOnTimeline' }, 'info', 6000, { actionLabel: { i18nKey: 'timeline.trackBar.dismissHint' }, onAction: () => {} })`（`Toast.tsx:163-176` 只有在 `onAction` 存在时才渲染按钮；`confirmAction` 不存在时仍按 `duration` 自动关闭，`:64`）。
   - 若只要纯文字自动消失：用 `showInfo(…, 6000)`，但见下一条。
2. **`dismissHint` 删用会撞死键棘轮。** 全仓 `dismissHint` 仅 `TimelinePanel.tsx:1614` 一处渲染与 `i18n.ts:1265,6107,10850` 定义；当前不在死键台账中（`src/lib/__tests__/__fixtures__/i18n-dead-baseline.json` 无此键）。若删除内联按钮而保留 `dismissHint` 文案，它会变成新死键 → `noDeadI18nKeys.test.ts:172-181` 的「新增死键必须为 []」红，且 `:188-192` 要求 `scanDeadKeys().length === baseline.ceiling`（`I18N_DEAD_CEILING = 113`）也会因多出 1 条而死。所以二选一必须同步做完：要么按上一条把它作为 Toast 的 `actionLabel` 继续落地；要么把 `i18n.ts` 的 en/zh 两处、types 接口（`i18n.ts:1265`）与界面引用一并删除。
3. **守卫测试不能"微调"，必须重写。** `TimelinePanel.scriptHint.test.ts:46-58` 的切片器按行查找 `showScriptHint && (`，找不到直接 `throw new Error('TimelinePanel: script-hint branch not found')`。移除内联分支后该文件会先抛错；旧断言（`role="status"` 在 hintRender 内、`{t.timeline.trackBar.dismissHint}` 按钮、`onClick={() => dismissScriptHint()}`、`not.toContain('createPortal')`）全部绑定旧实现。新的守卫应改为断言「触发条件成立时调用通知通道 + 文案 key 不变 + 仍写 sessionStorage + 不再渲染内联 `role="status"` 横幅」。
4. **触发时机需一次性守卫。** 原实现是渲染期条件（`:1603`）`showScriptHint` 由挂载时读 sessionStorage 决定（`TimelinePanel.tsx:200-210`），用户点「知道了」才写标记（`:211-214`）。若改为 `useEffect` 监听条件，需用 `useRef` 守卫（防 StrictMode 双调用/重渲染重复）；触发后立即写 `sessionStorage`，行为语义由「点关闭才不再提示」变为「展示一次（自动消失）即视为已提示」——与用户「过一会自己就消失、一次性引导」一致，但需在验收说明里明确这一行为变化。条件保持 `scriptHasSegments && clipCount === 0 && showScriptHint`（`TimelinePanel.tsx:1603`；`clipCount` 定义 `:361-363`；`scriptHasSegments` 来自 `VideoEditingInterface.tsx:2351`，`editorSegments.length > 0`）。
5. **其余提示的核查补充。** `git grep 'role="status"' -- src/components/video` 命中 50+ 处，复核均为面板/卡片/输入框内上下文状态（`InspectorPrimitives.tsx:52-56`、`EffectsInspector.tsx:46,117,207`、`AgentComposer.tsx:324-331`、`SegmentNotice.tsx`、`EffectsStudioModal.tsx` 及各项 ToolCard 等），与 `analysis.md` 表中「非全局一次性引导」结论一致；`YoloNotice.tsx:94-121` 本身已是浮层提示（带超时/关闭），不属于错位。故「对应相关的这种提示」确实只有 `TimelinePanel` 这一条属于「占布局流且排在 Footer 下」，不做大范围误伤。

### R2 症状 2（浏览器面板需要以 Footer 为基准向上弹出）

**证据复核（成立部分）**
- 挂载点 `<BrowserDock />` 在 `EditorWorkbench.tsx:124`、`.ws-upper`（`:93`）末尾；`.ws-upper` 为 `position: relative`（`editor-workbench.css:85-91`）。
- `.bw-dock` 样式 `position:absolute; top:0; bottom:0; left:0; z-index:40; width:var(--bw-dock-w, clamp(480px,46%,920px))`（`browser-workspace.css:115-136`），其定位父级就是 `.ws-upper`，所以它从左上铺满上区——与复现一致。
- 原生视图几何确实独立于 Dock 挂载点：`BrowserViewport.tsx:84-92` 用 `useViewBounds` 把占位 div 的 `getBoundingClientRect` 发给主进程（`useViewBounds.ts:31-85`）；`viewHost.js:33-55` 的 `computeLayout` 只吃 rect，遮挡检测为几何式（`occlusion.ts:19-38`）；`useViewBounds.ts:50-53` 在 `active=false` 时发 `null` 卸下原生视图。因此**主进程 `viewHost` 不需要改**，改正确定位/显隐即可。
- `LayoutMenu` 是现成的「按钮锚定、向上弹出」实现（`FooterToolbar.tsx:83-93`，`bottom: window.innerHeight - rect.top + MENU_GAP_PX`；`.ws-footer-menu { position: fixed; z-index: 1100; }` 在 `editor-workbench.css:297-301`），可借用坐标算法。

**反例 / 原报告推荐方案 A 中必须推翻的两个细节**
1. **不要用 `createPortal` 到 `document.body`。** 三条硬证据：
   - **token 丢失**：`--ws-bg/--ws-panel/--ws-raised/--ws-hover/--ws-border-subtle/--ws-text/--ws-text-secondary/--ws-text-tertiary/--ws-radius-*` 全部定义在 `.editor-workbench` 上（`editor-workbench.css:10-51`），`.bw-dock` 及 Dock 内部大量引用它们（`browser-workspace.css:126-128,145,163-166 …`）。`browser-workspace.css:12-23` 只为 `.editor-workbench, .bw-bubble` 重声明了 `--ws-agent/--ws-secure`，并没有给挂在 body 下的节点任何 `--ws-*` 兜底（全仓 `--ws-panel:` 仅在 `editor-workbench.css:12` 定义 1 次）。portal 到 body 后 `background: var(--ws-panel)` 等全部回落为透明/未定义，主题切换（`.light .editor-workbench`，`editor-workbench.css:53-62`）也失效。
   - **portal 棘轮测试会红**：`portalOccluders.test.ts:13,54-61` 要求任何 `createPortal(... document.body)` 的组件源码里出现 `role="dialog|alertdialog|menu|listbox|tooltip"` 或 `data-native-occluder`/`data-overlay`；`BrowserDock.tsx:65-74` 只有 `role="complementary"` 与 `data-browser-dock-root`，MARKER 不匹配 → 必须额外塞标记或进白名单（白名单只许减）。
   - **固定定位并不需要 portal**：`position: fixed` 相对视口定位，`overflow:hidden` 只在祖先存在 `transform/filter/perspective/contain/will-change` 时才裁剪 fixed 后代。对 `page.tsx`、`VideoEditingInterface.tsx`、`VideoEditorContainer.tsx`、`Container.tsx`、`useWorkbenchLayout.ts` 以及相关 CSS 复核 `transform|filter|contain|will-change|perspective` 均无命中；`.editor-workbench` 本身只有 `overflow:hidden; display:flex`（`editor-workbench.css:41-48`）。所以把 `.bw-dock` 改成 `position: fixed`、**组件继续留在 `.editor-workbench` 渲染树内**（建议移到 `.ws-main` 尾部，`EditorWorkbench.tsx:139` 附近，而不是 portal）即可拿回全部 token、主题覆盖，且不触发 portal 规则。
2. **`z-index: 1100` 会盖住模态框。** Tailwind 语义层级为 `overlay: 900`、`modal: 1000`、`popover: 1100`、`toast: 1200`（`tailwind.config.js:132-142`）；`Modal.tsx:79` 与 `ConfirmationDialog.tsx:157` 都用 `z-modal`（1000）。`.ws-footer-menu` 1100 是**瞬态**菜单（`FooterToolbar.tsx:95-105` 外部点击即关），不会与模态长期共存；而展开后的持久 Dock 若取 1100，会长期盖在所有 `z-modal` 对话框之上——这是新回归。推荐给 `.bw-dock` 取 workspace 层（低于 900/1000，例如 870–880；注意 `.agent-chat-fab` 850、`.agent-chat-floating-panel` 860 在 `video-editing.css:1303,1356`，需有意决定 Dock 与悬浮助手谁在上，但**必须低于 `z-modal:1000`**）。现有 `.bw-bubble` 的 1100（`browser-workspace.css:95`）是既存瑕疵，不要照抄到 Dock。

**原报告未覆盖的定位/尺寸/原生视图边界（实施必须处理，否则会出新 bug）**
- **`containerWidth` 依赖父元素宽**：`useDockResize` 里 `containerWidth = () => dockRef.current?.parentElement?.clientWidth ?? 1200`（`useDockLifecycle.ts:52`）；Dock 改为 fixed 且移到 `.ws-main` 后，`parentElement.clientWidth` 语义变成 `.ws-main` 宽（或 portal 时为 body 宽），与「锚定 Footer 弹出」的可用横向空间不再等价。应改为 `window.innerWidth` 或 Footer 实际宽度，并相应校核 `clampDockWidth`（`:40-43`，`containerWidth - OTHER_PANEL_MIN`）在固定浮层场景的合理性。
- **宽度百分比基准变了**：`width: var(--bw-dock-w, clamp(480px, 46%, 920px))`（`browser-workspace.css:123`）原本 `46%` 相对 `.ws-upper`；fixed 后百分比相对视口。应改成显式视口约束（如 `min(920px, calc(100vw - 24px))`），并保留用户拖拽覆盖 `--bw-dock-w`；最小宽 480 在小窗口（< ~520px）下要钳制到 `100vw - 24px`，否则溢出屏幕。
- **重锚不能只听 `window.resize`**：拖时间轴分割线（`EditorWorkbench.tsx:126-131` 的 PanelSplitter 改 `--ws-timeline-h`，`editor-workbench.css:123-130`）或切布局预设时 Footer 的 `top` 会变而窗口尺寸不变。需对 `.ws-timeline`/Footer 做 `ResizeObserver`（或在 `layout.resolved.timelineHeight` 变化时重算）更新 `bottom/height`。
- **原生视图 bounds 也要跟着重发**：`useViewBounds.ts:65-69` 只观察占位 div 自身（ResizeObserver）+ `window.resize` + `transitionend/animationend`。fixed 重锚时若占位 div 只是**平移**、尺寸不变（例如 Dock 固定高度随 Footer 上移），ResizeObserver 不会触发、原生网页会留在旧位置。重锚后必须触发一次 bounds 重算（可给视口加一个由定位状态派生的重算信号，或监听 Footer rect 变化后向桥重发，或在重锚样式变更时走 transition/animationend）。
- **收起/最小化与原生视图**：`BrowserDock.tsx:133` 的 `live={settled && !!tab}` 需叠加 `&& !collapsed`，收起态让 `useViewBounds` 发 `null`（`useViewBounds.ts:50-53`）卸下原生视图，否则「面板已缩成标题条但网页还悬着」。收起态不要 unmount 整个 Dock（否则 `needsFirstTab` 逻辑 `:51-53` 与 tab 状态会走重建路径）；只隐藏 body 区块并保留 header（约 40px，`browser-workspace.css:138-146`）。`useDockPhase` 的 `DOCK_ENTER_MS = 200` 门控（`useDockLifecycle.ts:18-38`）保留，原生视图必须在动画结束后才 `live`。
- **持久化精确断言会被破坏**：如果给 `DOCK_PREFS_KEY` 的 `{width, expanded}` 增加 `collapsed` 字段，`browserWorkspaceStore.test.ts:36-45` 的 `expect(JSON.parse(...)).toEqual({ width: DOCK_MIN_WIDTH, expanded: true })` 会因多字段而红，需同步改该断言；`readPrefs`（`browserWorkspaceStore.ts:52-64`）也要容错缺字段。
- **`data-expanded` 旧语义**：`browser-workspace.css:132` `.bw-dock[data-expanded]{width:100%;border-right:none}` 的「铺满上区」语义在 fixed 浮层下不成立，应改为「最大尺寸/铺满可用宽」或删掉该选择器；`browser-workspace.css:130,133-136,651-652` 的横向 `translateX(-8px)` 动效应改为纵向 `translateY(8px)` 向上弹出，并保持 `prefers-reduced-motion` 分支（`:657-658`）。
- **`BrowserDock.test.tsx` 影响面**：现有断言（`:38-45` 角色与占位、`:53-61` 滑动期间不发 bounds、`:192-206` 视口 rect 发布/关闭清空）在 fixed 定位下仍成立，但若改结构/收起态，应新增「底部对齐/收起发 null/不溢出视口」用例；`useDockResize` 现无直接单测，实施若改 `containerWidth` 应补。
- **挂载位置再确认**：`coverStudio.css:103-105` 只隐藏 `.ws-upper` 的 `.ws-left/.ws-right/[role=separator]`，不隐藏 Dock；把 `<BrowserDock />` 移到 `.ws-main` 末尾（`EditorWorkbench.tsx:139` `{assistant}` 之前）对封面工作区、`useOverlayDismiss`（`:42-65` 只在 `mainRef` 内处理 pointerdown，且 `.ws-footer-tools` 例外）都无冲突；如果仍在 `.ws-upper` 末，因无 transform 祖先也能 fixed 相对视口工作，但建议按 spec §4.6.1 语义放到 `.ws-main`。

### R3 症状 3（浏览器记录跨项目隔离）

**证据复核（成立部分）**
- `git grep -n -i "project" -- desktop/main/browserWorkspace src/components/browser src/lib/browserWorkspaceStore.ts` 复跑：**0 命中（exit 1）**；`src/types/browserWorkspace.ts:32-45,108-123,149-185` 无任何 projectId 字段；`EditorWorkbenchProps`（`EditorWorkbench.tsx:21-32`）无 projectId；`VideoEditingInterface.tsx:2236-2242` 渲染 `<EditorWorkbench>` 时未传项目标识；`page.tsx:150` 的 `BrowserWorkspaceProvider` 无项目参数。
- 持久化确实只有 profile 维度：`tabs.js:50` `tabsFile = (id) => path.join(deps.dir, \`tabs-${id}.json\`)`；`persistNow` `:54-61` 只写 `owner === 'user' && url` 的页签；`mountProfile` `:273-293` 恢复休眠页签；`adoptRun` `:252-267` 把 agent 页签转正并 `persistSoon()`；`releaseRunResources`（`index.js:177-186`）调 `adoptRun`；`mountProfile` 调用点只有 `index.js:354`（启动）与 `workspaceApi.js:38`（切 profile）。

**原报告未点明的最直接证据（补入证据链）**
- **应用内切项目时，主进程中甚至不会发生任何"重新挂载/tab 桶切换"**：`VideoEditorContainer.tsx:375-377` 只是用 `key={projectId}` 重新挂载 `VideoEditingInterface`；全仓没有任何「项目变化 → browser:* IPC」路径（`git grep project` 在上述三处为 0，且 `workspaceApi.js:32-41` 的 `switchProfile` 只在切 profile 调用）。所以切到项目 B 后主进程内存里的项目 A 页签**当场仍在**，无需重启或依赖文件恢复；重启后再由 `mountProfile('default')` 读 `tabs-default.json` 恢复（`tabs.js:273-293`）。两条路径都指向同一根因：`tabs` 缺项目作用域。
- **同源泄漏面：Agent 活动轨也不按项目隔离。** `activity` 是主进程全局内存数组（`stateStore.js:26,50-60`），`clearActivity()`（`stateStore.js:81`）全仓零调用（`git grep clearActivity` 仅此定义）。即便页签分桶完成，项目 B 的 Dock 的 Agent 活动栏仍会显示项目 A 的操作记录；`setProjectScope` 切桶时必须清空（或按项目隔离）activity。

**原方案 A 缺的边界/反例（实施必须补）**
- **busy 守卫缺失**：`switchProfile` 在 `busy()`（`control.holder() === 'agent' || control.inflight() > 0`，`workspaceApi.js:22,35`）时拒绝（`profile_busy`）。`setProjectScope` 若在 Agent 命令在途时直接 `close()` 全部页签，会销毁正在驱动的 `wc`（`tabs.js:225-241` 的 `close` 会 `viewHost.destroy` + `onTabClosed→cdp.release`，`index.js:243`）。必须同样先检查 `busy()` 并拒绝（新错误码如 `project_busy`），或在 renderer 侧排队；切桶时同时 `approvals.cancelAll()` 与 `runOpens.clear()`（后者 `mountProfile` 已有：「`tabs.js:276`」）。
- **旧文件兼容语义必须写死**：`tabs-<profileId>.json` 只作 `projectId == null` 的「无项目」桶，**进入任意有 projectId 的项目时不得回退读它**，否则老用户升级后第一次进项目仍会把历史跨项目页签灌进来；旧文件保留不删，不做自动迁移到某个项目（无从判断归属）。
- **竞态**：`setProjectScope` 是异步 IPC；若进项目 B 后 Agent 立即 `browser_open` 而 scope 尚未切换，agent 打开会落到旧桶/空桶。原方案的 `project_id` 透传可兜底，但需明确主进程 `open` 时对 `cmd.project_id` 与 `activeProjectId` 不一致的处理（拒绝或先切桶），并给 `controlServer.js:95-102` 的 `validateCommand` 补 `body.project_id` 校验（目前不校验该字段，只校验 `id/run_id/type/tab_id/args`）。
- **IPC 契约补齐**：新增 `browser:set-project` 需同时改 `desktop/main/browserWorkspace/bridge.js:17-55`（`VALIDATORS` + `METHODS`，validator 接受 `string(1..96)` 或 `null`，与 `MAX_ID=96` 对齐）、`desktop/preload/preload.js:65-101`、`src/types/browserWorkspace.ts:149-185`（可选方法）、`browserBridge.ts:30-40` 的 `bridgeCan` 检测（旧主进程缺方法降级为现状，不抛错——与 `onToggleDock` 约定一致）。
- **文件安全化**：`tabsFile` 当前直接 `path.join(deps.dir, \`tabs-${id}.json\`)`（`tabs.js:50`）。projectId 仅当匹配 `[A-Za-z0-9_-]{1,64}`（UUID 36 字符合规）直接使用，否则 `sha1(projectId).slice(0,16)`；对 `..`、`/`、`\`、NUL 一律走哈希分支，避免路径穿越。
- **`adoptRun` 归属**：保留「Agent 页签转正」，写回**当前 activeProjectId 的桶**；配合 `project_id` 透传校验，确保项目 A 的 run 不会把页签 adopt 进项目 B 的桶。
- **回归断言**：`control.test.js:189,210` 硬编码 `tabs-default.json` 需随分桶更新；`control.test.js:44-56` `makeTabs` 调 `mountProfile('default')` 需保持兼容（默认无项目桶）。应新增用例：A 桶页签不出现在 B 的 `mountScope`；`adoptRun` 回写当前项目桶；旧 `tabs-default.json` 仅在 `projectId == null` 时恢复；busy 时拒绝切桶；切桶清 activity；`npm run test:browser` 全绿。前端若改 store prefs（`browserWorkspaceStore.test.ts:36-45`）同步改断言。
- **反例排除（与原文一致）**：不按项目切 `persist:wb-<profile>` 分区——`profiles.js:21-23` 的 `partitionFor` 是 cookie persister / hardening / loginSites 共享的登录态约定，切分区会导致每项目重新登录，违背 spec §4.2.2。方案 B（切项目即重置）只止血、丢失同项目重启恢复，保留作降级但非最终推荐。

---

## 评审结论

**总评**：原报告的三条根因锚点全部经基线 `a963c56c` 盘面复核确认，证据链基本成立；但原「症状 2 推荐 A」里的 **portal 到 body** 与 **z-index 1100** 两处细节若照抄实施会引入新问题（token 丢失、portal 测试必红、盖住模态框），且遗漏了 `showInfo` 无 action 参数、`dismissHint` 死键棘轮、`useDockResize` 的 `parentElement` 依赖、原生视图纯平移不重发 bounds、切桶缺 busy 守卫与 activity 泄漏等边界。下面给出**最终唯一推荐方案**（每症状一个，不再保留"或"式摇摆）。

### 症状 1 — 最终推荐：**删除内联横幅，改走应用级右上角 Toast（方案 A，按 R1 修正）**

- **动作**：删除 `TimelinePanel.tsx:1603-1617` 的内联 `role="status"` 横幅；在 `scriptHasSegments && clipCount === 0 && showScriptHint` 首次成立时（`useEffect` + 一次性 `useRef` 守卫）触发通知。
  - 若要保留「知道了」操作按钮：调用 `showNotification({ i18nKey: 'timeline.trackBar.scriptNotOnTimeline' }, 'info', 6000, { actionLabel: { i18nKey: 'timeline.trackBar.dismissHint' }, onAction: () => {} })`——`showInfo` 无 action 参数（`NotificationContext.tsx:101-103` 对比 `:37,62-67`），且 `actionLabel` 必须配 `onAction` 才渲染（`:84-86`，`Toast.tsx:163-176`）。
  - 若只要纯文字自动消失：改用 `showInfo({ i18nKey: 'timeline.trackBar.scriptNotOnTimeline' }, 6000)`，同时把 `dismissHint` 从 `i18n.ts:1265,6107,10850`（接口类型 + en + zh）与所有引用一并删除，避免新死键撞 `noDeadI18nKeys.test.ts:172-192` 的 ceiling（113）棘轮。
  - 触发后立即写 `sessionStorage` 的既有键 `ecliptrix-hint-dismissed:${projectId ?? taskId}:script-not-on-timeline`（保持按项目一次性）并置 `showScriptHint=false`。
  - 更新 `TimelinePanel.scriptHint.test.ts`（旧切片器在 `:46-58` 找不到分支会 throw，须整体改为断言「调用通知通道 + 文案 key 不变 + 不再渲染内联 `role="status"` + sessionStorage 键保持」）。
- **理由**：`ToastContainer` 已是全应用唯一的标准右上角自动消失通道（`fixed top-4 right-4 z-[10002]`、`role="alert"`、按 `duration` 自动关闭、支持 `{i18nKey}` 随语言切换），零新建机制即满足用户「显示到界面右上方、浮动 Tip、过会儿自己消失」；移除布局流横幅后不再出现 Footer 下方多出的容器、不挤压时间轴；其它内联提示（Inspector/Effects/AgentComposer 等）均为上下文状态，复核后维持不动，不做扩大化改动。

### 症状 2 — 最终推荐：**Dock 留在 `.editor-workbench` 渲染树内（移到 `.ws-main` 尾部），改为 `position: fixed`，按浏览器按钮 rect 向上弹出、`z-index` 落在 modal 之下、增加 `collapsed` 收起态（方案 A′）**

- **挂载**：`<BrowserDock />` 不 portal、不挂在 `document.body`；保留在 `EditorWorkbench` 的 `.editor-workbench` 子树（建议移到 `.ws-main` 尾部，`EditorWorkbench.tsx:139` 附近，与 spec §4.6.1 一致）。**不采用原报告 A 的 portal 方案**：portal 到 body 会丢 `--ws-*` 变量（仅 `.editor-workbench` 定义，`editor-workbench.css:10-51`；`browser-workspace.css:12-23` 只补了 `--ws-agent/--ws-secure`）、并使 `portalOccluders.test.ts:13,54-61` 因 `BrowserDock` 无 `role=menu/dialog/...` 而红；而 `position: fixed` 在当前无 `transform/filter/perspective/contain` 祖先的树里本就相对视口工作（`overflow:hidden` 不裁 fixed 后代）。
- **坐标**：`BrowserFooterButton` 暴露锚点（如 `data-browser-footer-anchor` 或向 store 上报 rect）；`BrowserDock` 用 `left = 按钮 left`（clamp 到视口内）、`bottom = window.innerHeight - 按钮 rect.top + GAP`、`height = min(推荐值, 按钮 top - 安全边距)`、宽度改为视口约束 `min(920px, calc(100vw - 24px))`（固定后 `%` 不再相对 `.ws-upper`）。用 `ResizeObserver` 观察 Footer / `.ws-timeline` 并在布局变化时重算（不能只监听 `window.resize`，拖时间轴分割线不会触发 resize）；重锚后必须触发一次原生视图 bounds 重算（`useViewBounds.ts:65-69` 不会对纯位置变化做响应）。
- **层级**：`.bw-dock` z-index 取 workspace 层（低于 `overlay:900`/`modal:1000`，建议 870–880），**不得采用 `.ws-footer-menu` 的 1100**（`tailwind.config.js:137-142`、`Modal.tsx:79`、`ConfirmationDialog.tsx:157` 都在 `z-modal:1000`，否则展开的 Dock 会盖住模态框）。
- **可缩小**：store 增加 `collapsed`（持久化需同步 `browserWorkspaceStore.test.ts:36-45` 的精确 `toEqual({width,expanded})` 断言）；收起态只保留 header 条并传 `live={settled && !!tab && !collapsed}`（`BrowserDock.tsx:133`），让 `useViewBounds.ts:50-53` 发 `null` 卸下原生视图防残影；收起不 unmount 整个 Dock，`DOCK_ENTER_MS` 门控保持；`data-expanded` 的 `width:100%`（`browser-workspace.css:132`）与横向动效（`:130,133-136,651-652`）改为浮层最大尺寸/纵向弹出。
- **宽度拖拽**：`useDockResize` 的 `containerWidth()`（`useDockLifecycle.ts:52`）从 `parentElement.clientWidth` 改为视口/Footer 宽；`clampDockWidth` 小窗钳制。
- **不动主进程**：`viewHost.computeLayout`（`viewHost.js:33-55`）、`occlusion.ts`、`useViewBounds` 协议均无需改；仅前端定位/状态层 + 测试同步（`BrowserDock.test.tsx`、store 测试、`FooterToolbar.test.ts`）。
- **理由**：直接满足「以点击的浏览器按钮 / Footer 为基准、像 Windows 任务栏菜单一样向上弹出、可再缩小」；复用同 Footer 已验证的按钮锚定坐标思路（`FooterToolbar.tsx:83-93`）；避免 portal 的 token/测试两项回归；层级在模态之下不阻断已有关键弹窗；原生页面由现有几何协议自动跟随（补齐纯平移重发即可）。

### 症状 3 — 最终推荐：**标签页按 `(profileId, projectId)` 分桶持久化 + 显式项目作用域切换 + Agent `project_id` 透传（方案 A，按 R3 补齐边界）**

- **主进程**：`tabs.js` 的 `tabsFile(profileId, projectId)` 分桶（projectId 非 `[A-Za-z0-9_-]{1,64}` 走 `sha1(projectId).slice(0,16)`，防路径穿越）；新增 `mountScope(profileId, projectId)`（`mountProfile` 作其 `projectId == null` 特例）：先对旧桶 `persistNow()` → 销毁全部页签（连带 `cdp.release`）→ `approvals.cancelAll()` → `runOpens.clear()` → 读目标桶（现有 `checkUrl` 过滤保持）→ 空则建空白页签；启动与切 profile 时 scope 重置为 `null`（仅读旧 `tabs-<profile>.json`，**不得**把无项目桶回退给有项目桶）；`adoptRun` 写回当前 activeProjectId 的桶。`clearActivity` 未被调用（`stateStore.js:81`）：切 scope 时清空 activity（或按项目隔离），否则项目 B 的 Agent 活动栏仍带项目 A 记录。
- **IPC/契约**：新增 `browser:set-project`（`bridge.js` `VALIDATORS`+`METHODS`、`preload/preload.js`、`types/browserWorkspace.ts` 可选方法、`browserBridge.ts` `bridgeCan` 降级检测）；`workspaceApi.setProjectScope(projectId)` 带 `busy()` 守卫（`workspaceApi.js:22,35`，在途 Agent 时拒绝如 `project_busy`，不摧毁正在驱动的页签）；`controlServer.validateCommand` 补 `body.project_id` 校验；Agent 路径：`webToolAdapter.ts:182-187` 的 `browserHeaders` 增 `x-project-id`（当 `context.projectId` 存在），后端经 `run.project_id`（`web_research_models.py:282`、`run_registry.py:28`、`researchRunClient.ts:57`）透传到主进程 `command` body，主进程校验与当前 scope 不一致时拒绝/校正，避免 Agent 在项目 B 把页签写进 A 桶或反之。
- **渲染层**：`BrowserWorkspaceProvider` 增加 `setProjectScope` 或 `useBrowserProjectScope(projectId)`，由 `VideoEditingInterface`/`VideoEditorContainer` 在 `projectId` 变化时调用（`projectId ?? null`）；退出项目回列表置 `null`。
- **测试**：新增 A/B 桶互不可见、`adoptRun` 回写、旧文件仅无项目读取、busy 拒绝、切桶清 activity；更新 `control.test.js:189,210` 的 `tabs-default.json` 断言；`npm run test:browser` 全绿；前端 store/context 测试（若改 prefs，同步 `browserWorkspaceStore.test.ts:36-45`）。
- **理由**：根因是主进程标签页存储只有 profile 维度、切项目无任何作用域事件、agent 页签经 `adoptRun` 转正后写进同一文件；按 `(profile, project)` 分桶同时保留 `persist:wb-<profile>` 的登录 Cookie 共享（spec §4.2.2，不按项目切 Electron 分区），彻底隔离不同项目的用户页签与 Agent 遗留页签，并让同项目重启后仍能恢复。方案 B 仅作排期紧张时的降级止血，不列最终推荐。

### 明确的裁决（防实施误操作）

- 原报告症状 2 方案 A 中 **「portal 到 `<body>`」→ 否决**（丢 `--ws-*` token + `portalOccluders` 棘轮必红），改为留在 `.editor-workbench` 树内 fixed。
- 原报告症状 2 方案 A 中 **「z-index: 1100（与 `.ws-footer-menu` 同层）」→ 否决**（高于 `z-modal:1000` 会盖住模态框），改为低于 modal 的 workspace 层（建议 870–880）。
- 原报告症状 1 方案 A 中 **`showInfo(..., action)` 的写法 → 修正**（`showInfo` 无 action 参数；保留「知道了」需改 `showNotification`）。
- 症状 1 其余内联提示保持原样、症状 2 主进程 `computeLayout` 及遮挡协议不改、症状 3 不按项目切分区 —— 三项均维持原判断。
- 实施前复核：以上行号以 `a963c56c` 为基线，落改前请重新核对；本评审节点未修改任何源码、未执行 `git commit`。

---

## 实施过程发现的方案缺陷

> 实施节点（Subtask #2）。落改时按盘面复核了基线，以下为推荐方案在实际落地时发现需要修正/补全的点，以及实施采用的做法。

1. **`actions.open` 的 `project_id` 与当前 scope 不一致时「拒绝」会阻断 Agent 首次打开（R3 方案「拒绝/校正」二选一落地为「先切桶 + 已持有页签才拒绝」）。**
   R3 写「主进程校验与当前 scope 不一致时拒绝/校正」。实测：`open` 是新 run 的**第一**条命令（同 run 尚无页签），若直接拒绝，Agent 在项目 B 的首次 `browser_open` 永远 `project_scope_mismatch`——因为 `setProjectScope` 是异步 IPC，Agent 可能先到。实施采用「校正」：`actions.open` 在该 run **尚未持有页签**时调用 `switchProjectScope(cmd.project_id)` 先切桶再打开；若该 run 已经持有页签（切桶会销毁正在驱动的 `wc`），才抛 `WorkspaceError('project_scope_mismatch')`（`controlServer.ERROR_STATUS` 已登记 409）。`switchProjectScope` 在 `index.js` 里注入（`tabs.mountScope` + `stateStore.clearActivity()` + `touch()`）。

2. **`computeDockPlacement` 的 `left` 钳制必须按实际 Dock 宽度（`dockWidth` / `expanded`）计算，而不是固定 480。**
   实施初版按「最小宽 480」钳 `left`，结果默认宽度 `min(920px, 100vw-24px)` 的浮层从右缘溢出；改为按 `expanded ? 可用宽 : min(dockWidth ?? 920, 可用宽)` 计算 `maxLeft`，并随 `snapshot.dockWidth / expanded` 重算（依赖数组已加）。`BrowserDock.test.tsx` 的 `computeDockPlacement` 用例按新签名（第三参 `{ dockWidth?, expanded? }`）更新，并补「窄 Dock 允许更大 left」的断言。

3. **`useViewBounds` 的 `refreshKey` 参数：重锚后必须重发 bounds（评审 R2 的「原生视图纯平移不重发」）。**
   实施给 `useViewBounds` 增加第 4 个可选参数 `refreshKey`（默认 `undefined`，旧调用点零改动），`BrowserViewport` 增可选 `boundsKey` 透传；`BrowserDock` 以 `placement.left:placement.bottom:placement.maxHeight:collapsed` 拼 key。其中 `collapsed` 变化会同步走 `live=false → setBounds(null)` 的既有卸载路径。

4. **`useDockResize` 的 `clampDockWidth` 语义在 fixed 浮层下也变了。**
   原来 `containerWidth - OTHER_PANEL_MIN(160)`（父容器减去另一侧最小宽）；fixed 浮层没有「另一侧面板」，改为 `min(920, max(480, viewportWidth - 24))`（`DOCK_MARGIN=24`），`containerWidth()` 改为 `window.innerWidth`（原 `parentElement.clientWidth` 在 `position:fixed` 后不再等价）。

5. **`tabs.js` 的 `mountScope` 旧桶文件名规则。**
   实现为 `tabs-<profile>-<bucket>.json`，无项目时仍是 `tabs-<profile>.json`（`bucketOf(null) === ''`）；非 `[A-Za-z0-9_-]{1,64}` 的项目 id 走 `p` + `sha1` 前 16 位（`../evil` 也安全）。旧 `tabs-<profile>.json` **只**在 null 桶被读取，进项目桶不回退（新增用例钉住）。

6. **`clearActivity` 在切 scope 时必须调用（原 `stateStore.js:81` 零调用的死代码）。**
   `workspaceApi.setProjectScope` 与 `index.js` 的 `switchProjectScope` 都在切桶后调 `stateStore.clearActivity()`；`integration.test.js` 新增「切桶后 `activity.length === 0`」断言。

7. **`service.py` 触碰 350 行预算。**
   给 `driver.command` 加 `project_id` 后 `service.py` 一度 351 行（超 `test_line_budgets_bw.py` 预算 350）。把 `project_id=(run.project_id if kind == "open" else None)` 内联到单行后回到 350 行，未改预算表。

8. **`VideoEditingInterface` 的接入点。**
   新增 `useBrowserProjectScope(projectId ?? null)`（`BrowserWorkspaceContext.tsx`），在 `VideoEditingInterface` 顶部调用；旧主进程缺 `setProjectScope` 时用 `bridge?.setProjectScope?.(...)` 可选方法检测静默降级，不抛错。

9. **验证记录（实施节点实跑）**
   - `npx vitest run src/components/browser/__tests__`（12 文件 / 124 tests）全绿；含新增 `anchors_the_dock_above_the_footer_button_so_it_opens_upwards`、`minimizes_to_a_title_bar_and_detaches_the_native_view_when_collapsed`、`computeDockPlacement` 用例。
   - `npx vitest run src/components/video/timeline/__tests__/TimelinePanel.scriptHint.test.ts`（7 tests）全绿（已改写为「通知通道 + 文案 key + 一次性 + 无内联横幅」守卫）。
   - `npx vitest run src/lib/__tests__/browserWorkspaceStore.test.ts`（12 tests）、`browserWorkspaceCopy.test.ts`（12）、`browserWorkspace.surface.test.ts`、`noDeadI18nKeys.test.ts` 全绿（`dismissHint` 继续作为 Toast `actionLabel` 落地，死键棘轮未升）。
   - `cd desktop && node scripts/test-browser-workspace.js`：**PASS，150 checks**（原 147，+3 个分桶隔离用例：A/B 桶互不可见、legacy 仅 null 桶可读、unsafe id 哈希）。
   - `cd backend-services/basic-service && python -m pytest ...`（browser workspace 相关 7 个文件）：**105 passed**，`test_line_budgets_bw.py` 通过。
   - `npm run type-check`：我改动的文件零 TS 错误（剩余错误为仓库既有的 `docs/diagnoses/*/repro*.test.ts` 与 `SkillRouterSettingsPanel.test.tsx`，与本次无关）。
   - 未执行 `git commit`（留给下一节点）。

