# 视频剪切弹窗：空格键播放/暂停闭包过期 + 预览源写入 localResolvedUrl 被当作后端剪切源

> 范围：`VideoCutModal`（视频剪切弹窗）与 `WatermarkRemovalModal`（水印去除弹窗）两个缺陷的定位分析。
> 本节点只做诊断，不改业务代码。

## 问题描述

### 缺陷 1：空格键切换播放/暂停在第二次按键时失效
- 打开视频剪切弹窗（或水印去除弹窗），视频处于暂停态。
- 第 1 次按空格：视频开始播放（符合预期）。
- 第 2 次按空格：**预期暂停，实际仍在播放**；用鼠标点击播放按钮则可以正常暂停。
- 期望：连续按空格可在播放/暂停之间反复正确切换。

### 缺陷 2：预览代理源被写入 `metadata.localResolvedUrl` 并当作后端剪切源
- 对一条远程视频素材（未落盘到 `cacheUrl`，本地预览代理默认开启，`localProxyStatus='ready'` 且 `localProxyUrl` 为 `blob:` 对象 URL；或 `previewProxyStatus='cached'` 且有 480p `previewProxyLocalUrl`）在素材库发起「剪切素材」，在 `VideoCutModal` 中选好范围后点「导出切片」。
- 实际：`VideoCutModal` 把**预览用的** `videoSource`（`blob:` 对象 URL 或 480p 预览代理 URL）写回素材对象的 `metadata.localResolvedUrl`，父组件随后把它作为 `source_ref` / `video_url` 发给 `/api/video-cut` 后端，导致远程素材剪切要么直接失败，要么切出的是 480p 低码率片。
- 期望：后端剪切应使用原始/已落盘（`cacheUrl`、本地存储 URL 或远程原始 URL）源地址，预览代理源不得写入 `localResolvedUrl` 用于剪切导出；输出应保持原码率。

## 复现步骤

### 缺陷 1（手动复现，剪切弹窗）
1. `npm run dev` 启动前端与后端，进入视频编辑工作区，添加任意一条视频素材。
2. 在素材库对该素材点击「剪切素材」，打开 `VideoCutModal`（`src/components/video/components/VideoCutModal/VideoCutModal.tsx`）。
3. 保持视频处于暂停状态（刚打开时 `isPlaying=false`），把焦点放在弹窗内空白处（不要聚焦到输入框）。
4. 按一次空格 → 视频开始播放（预期内）。
5. 再按一次空格 → **实际仍在播放**，没有暂停；反复按空格始终无法暂停。
6. 对照：用鼠标点击左下角播放/暂停按钮 → 可以正常暂停/播放，证明 `handlePlayPause` 本身没问题，问题只在键盘监听闭包。

### 缺陷 1（水印去除弹窗）
1. 在素材库对一条视频点击「去除水印」，打开 `WatermarkRemovalModal`（`src/components/video/components/WatermarkRemovalModal/WatermarkRemovalModal.tsx`）。
2. 按一次空格 → 开始播放；再按一次空格 → **实际仍在播放**，无法暂停（鼠标点按钮可暂停）。

### 缺陷 1（无需浏览器的代码级复现）
- 读 `VideoCutModal.tsx:118-132`：`useEffect` 依赖数组是 `[isOpen]`，内部 `document.addEventListener('keydown', handleKeyDown)` 闭包调用 `handlePlayPause`；而 `handlePlayPause` 是 `useCallback(..., [isPlaying])`（`VideoCutModal.tsx:156-165`）。
- `isPlaying` 从 `false` 变 `true` 时，该 `useEffect` **不会重建**，监听器一直持有 `isPlaying=false` 那一版 `handlePlayPause` → 第 2 次空格仍走 `else { play() }` 分支。
- 同类写法：`WatermarkRemovalModal.tsx:100-117`（依赖 `[isOpen, isProcessing]`）+ `WatermarkRemovalModal.tsx:140-149`（`[isPlaying, isProcessing]`）。

### 缺陷 2（手动复现）
1. 素材库中存在一条**远程**视频素材：`url` 为 http(s) 远程地址、`cacheUrl` 为空（尚未落盘），本地预览代理默认开启（`src/lib/playbackFlags.ts:84-97` `isLocalPreviewEnabled()` 默认返回 `true`），且 `localProxyStatus='ready'`、`localProxyUrl` 为 `blob:` 对象 URL（`useLocalMaterialDownload.ts` 在下载成功后写入，约 `:314`）。前置条件补充（评审核验）：`localProxyUrl`（blob:）只对**被时间轴引用**的素材启动下载（`useMaterialManagement.ts:610-647` 把 `timelineMediaMaterialIds` 传入 `useLocalMaterialDownload`），且视频分支还需先满足 `previewProxyStatus === 'cached'`（`useLocalMaterialDownload.ts:429-448`）；未入时间轴的远程素材只会走 480p 预览代理分支（`previewProxyStatus='cached'` + `previewProxyLocalUrl`，由 `useRemoteMaterialPrefetch.ts:153-167, 395-428` 的 ingest/lookup 回填）。
2. 对该素材点击「剪切素材」打开 `VideoCutModal`，设置起止时间并「创建切片」，点击「导出切片」。
3. 打开浏览器网络面板观察 `POST /api/video-cut`（前端 API `src/lib/api/videoCut.ts:22-26` → Next 代理 `src/app/api/video-cut/route.ts:4` → 后端 `POST /api/video/cut`，`video_router.py:1129`）：
   - 请求体 `source_ref` / `video_url` 是 `blob:http://.../...`（或 `http://<host>/api/storage/files/preview-proxies/<materialId>/480p.mp4`），**不是**原始/缓存源地址。
4. 实际结果：
   - `blob:` 源 → 后端解析直接抛错，剪切失败（弹窗提示切分失败，`success=false`，message 含 `unsupported media reference scheme: blob`）。
   - 预览代理 URL 源 → 若该路径可在存储根下解析到文件，则切出来的是 **480p 预览代理文件**（低码率），而非原码率。（前提补充：同源绝对 URL 只有在 host 属于 `LOCAL_HOSTS = {localhost, 127.0.0.1, ::1}`（`local_media_resolver.py:43`）时才会被 `:157-160` 剥 host 当本地路径解析；若前端部署在非 loopback 主机，该同源 URL 会被 `:210-212` 判为远程并报 `remote media references are disabled`，表现为剪切失败而非低码率。）

## 根因分析

### 缺陷 1 根因：键盘监听的 `useEffect` 依赖漏了 `handlePlayPause`，闭包固定在 `isPlaying=false`

**VideoCutModal.tsx:118-132**
```ts
// 处理键盘事件
useEffect(() => {
  const handleKeyDown = (e: KeyboardEvent) => {
    if (!isOpen) return;
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === ' ') {
      e.preventDefault();
      handlePlayPause();              // ← 捕获的是本次 effect 运行时的 handlePlayPause
    }
  };
  document.addEventListener('keydown', handleKeyDown);
  return () => document.removeEventListener('keydown', handleKeyDown);
}, [isOpen]);                           // ← 依赖只有 isOpen，isPlaying 变化不重建监听
```

**VideoCutModal.tsx:156-165**
```ts
const handlePlayPause = useCallback(() => {
  if (originalVideoRef.current) {
    if (isPlaying) {                    // ← 闭包内 isPlaying 永远是首次挂载时的 false
      originalVideoRef.current.pause();
    } else {
      originalVideoRef.current.play();
    }
    setIsPlaying(!isPlaying);           // ← 仍把状态写成 true
  }
}, [isPlaying]);                        // ← 回调本身依赖 isPlaying，但没人把它放进监听 effect 的依赖
```

执行时序：
1. 弹窗打开：`isPlaying=false`，effect 运行一次，注册的 `handleKeyDown` 引用闭包 `handlePlayPause(isPlaying=false)`。
2. 第 1 次空格：调用该闭包 → `play()`，`setIsPlaying(true)`。组件重渲染，产生了新的 `handlePlayPause(isPlaying=true)`，但 `useEffect` 依赖 `[isOpen]` 未变，**不会重新注册监听**。
3. 第 2 次空格：仍调用旧闭包 → `isPlaying` 仍是 `false` → 再次 `play()`（对已播放的 video 是空操作），`setIsPlaying(true)` → 视频不暂停。
4. 鼠标点击按钮：`onClick={handlePlayPause}`（`VideoCutModal.tsx:484`）来自最新一次渲染，所以每次都是最新的 `isPlaying` → 按钮能正常暂停。

**WatermarkRemovalModal.tsx:100-117 + :140-149** 是同一根因的复制品：
- 监听 effect 依赖 `[isOpen, isProcessing]`，不含 `isPlaying` / `handlePlayPause`；
- `handlePlayPause` 依赖 `[isPlaying, isProcessing]`，同样在 `isPlaying` 变化后不重建监听。
- 额外证据：水印弹窗的 `<video>` 没有绑定 `onPlay` / `onPause` 同步 `isPlaying`（只有 `onEnded={() => setIsPlaying(false)}`，`WatermarkRemovalModal.tsx:537-546`），状态完全由 `handlePlayPause` 自己驱动，因此该弹窗必然在第二次空格无法暂停。

**间接影响（同类写法）**：`MediaPreviewModal.tsx:65-94` 的键盘监听依赖 `[isOpen, material]`，其 `handlePlayPause`（`:161-174`）同样依赖 `isPlaying`。只要 `material` 对象引用稳定，也会出现相同的 stale 闭包。可一并修复或单独登记。

### 缺陷 2 根因：预览选源与后端剪切源共用同一个 `videoSource`，并被写回 `localResolvedUrl`

**第 1 步：预览源由带预览偏好的解析器算出（VideoCutModal.tsx:72-88）**
```ts
const resolvedPlayback = useMemo(() => {
  if (!material) return null;
  return resolveSequencePlaybackUrl(
    { url: material.url, cacheUrl: material.cacheUrl, materialId: material.id },
    [material],
    {
      preferLocalProxy: true,       // ← 优先 blob: 本地预览
      preferPreviewProxy: true,     // ← 其次 480p 预览代理
    },
  );
}, [material]);

const videoSource = resolvedPlayback?.url || material?.url || '';
```

**第 2 步：解析器按偏好把预览源放在最前（resolveSequencePlaybackUrl.ts:110-146）**
```ts
let localPrimary: string | undefined;
if (!directLocal && opts?.preferLocalProxy === true
    && material.localProxyStatus === 'ready' && material.localProxyUrl) {
  localPrimary = material.localProxyUrl;        // ← blob: 对象 URL
}
pushIfNew(candidates, localPrimary);
...
if (!directLocal && opts?.preferPreviewProxy === true
    && (material.previewProxyStatus ?? '') === 'cached') {
  const pp = effectivePreviewUrl(material, { preferPreviewProxy: true, fallback: 'origin' });
  const proxyLocal = toAbsolutePlaybackUrl(material.previewProxyLocalUrl);
  if (pp && pp === proxyLocal) proxyPrimary = pp;   // ← 「绝对化」的 480p 代理 URL
}
pushIfNew(candidates, proxyPrimary);
```
`toAbsolutePlaybackUrl` 对 `blob:` 原样返回（`selectPlaybackUrl.ts:92`），对相对路径加 `window.location.origin`（`:110`）。

**第 3 步：导出时把预览源写进 `metadata.localResolvedUrl`（VideoCutModal.tsx:301-308）**
```ts
if (onExportClips) {
  onExportClips(clips, {
    ...material,
    metadata: {
      ...material.metadata,
      localResolvedUrl: videoSource,     // ← 把 blob: / 480p 预览代理写进 localResolvedUrl
    },
  });
```
预览渲染本身用 `videoSource` 是正确的（`<video src={videoSource}>`，`:469`、`:650`）；问题在于**同一个值被当作导出/后端剪切源**。

**第 4 步：父组件把 `metadata.localResolvedUrl` 第一顺位取作后端源（VideoEditingInterface.tsx:1395-1409）**
```ts
const sourceRef =
  originalMaterial.metadata?.localResolvedUrl ||
  originalMaterial.cacheUrl ||
  originalMaterial.url ||
  originalMaterial.serverUrl ||
  '';
...
const cutResponse = await videoCutAPI.cutVideoClips({
  task_id: taskId, source_ref: sourceRef, video_url: sourceRef,
  material_id: originalMaterial.id, clips: clipRequests, generate_thumbnails: true,
});
```

**第 5 步：后端解析要求本地文件引用，拒绝 `blob:` 与远程 URL**

- 前端代理：`src/lib/api/videoCut.ts:22-26` POST `/api/video-cut`；`src/app/api/video-cut/route.ts:4-6` 转发到后端 `/api/video/cut`（`createPassthroughRoute`）。
- 后端路由与模型：`video_router.py:1129-1177` → `VideoCutService.cut_video_clips_to_local_storage`（`video_cut_service.py:47-52`）：
```python
resolved_source = resolve_media_reference(
    request.normalized_source_ref,
    material_id=request.material_id,
    allow_remote=False,          # ← 远程引用一律拒绝
)
```
- 解析器：`local_media_resolver.py:146-163`、`:200-229`
```python
if scheme in {"file", "ftp", "rtsp", "rtmp", "gopher", "data", "blob", "javascript"}:
    raise LocalMediaResolveError(f"unsupported media reference scheme: {scheme}")   # ← blob: 直接失败

if scheme in {"http", "https"}:
    host = (parsed.hostname or "").lower()
    if host in LOCAL_HOSTS:
        return unquote(parsed.path), False    # ← 同源/preview-proxies 路径当作本地文件解析
    return raw, True                          # ← 外部 http(s) → is_remote
...
if is_remote:
    if not allow_remote:
        raise LocalMediaResolveError("remote media references are disabled")       # ← 远程原始 URL 也被拒
```
- 预览代理 URL 形态：`/api/storage/files/preview-proxies/<materialId>/480p.mp4`（`preview_proxy_service.py:569-580` `_local_url_for`，输出目录默认 `static/uploads/preview-proxies` 位于 `STORAGE_ROOT` 下，`config.py:651`）。
- 因此当 `source_ref` 是 480p 预览代理的绝对同源 URL 时，`_normalize_reference` 剥掉 host 后走到 `_resolve_route_path`（`/api/storage/files/` 前缀 → 存储根，`local_media_resolver.py:45-51`、`:166-197`），在存储根下能找到该 480p 文件 → **剪切成功但输出为 480p 低码率片**；这就是「切出低码率片」的机理。

**证据链小结**
| 环节 | 位置 | 证据 |
|---|---|---|
| 预览源偏好 `preferLocalProxy/preferPreviewProxy` | `VideoCutModal.tsx:72-88` | `preferLocalProxy:true, preferPreviewProxy:true` |
| 解析器把 blob / 预览代理放最前 | `resolveSequencePlaybackUrl.ts:110-146` | `localPrimary = material.localProxyUrl`；`proxyPrimary = toAbsolutePlaybackUrl(previewProxyLocalUrl)` |
| 写回 `localResolvedUrl: videoSource` | `VideoCutModal.tsx:301-308` | 导出回调的实参 |
| 父组件第一顺位使用 `metadata.localResolvedUrl` | `VideoEditingInterface.tsx:1395-1409` | `source_ref: sourceRef, video_url: sourceRef` |
| 后端拒绝 `blob:` / 远程 | `local_media_resolver.py:154-155, 210-212` | `unsupported media reference scheme: blob`；`remote media references are disabled` |
| 后端把同源 `/api/storage/files/...` 当本地文件（含 preview-proxies） | `local_media_resolver.py:157-160, 45-51, 166-197` | 找得到 480p 文件 → 低码率 |
| 已有相关诊断（同一点位的绝对 URL 回写） | `docs/diagnoses/video-export-packaged-desktop-loopback-ssrf/analysis.md:183-207, 313` | 已记录 `VideoCutModal.tsx:301-308` 把绝对预览 URL 写回 `localResolvedUrl` |

**附带发现（修复缺陷 2 时需注意）**
- `selectPlaybackUrl(material, { purpose: 'export' })`（`selectPlaybackUrl.ts:239-264`）自称「preview-only blob/media-proxy/preview-proxy URLs never emitted」，但它的 `const local = [m.localResolvedUrl, m.cacheUrl, m.url, m.serverUrl].find(candidate => isLocalMediaReference(candidate))` 分支中，`isLocalMediaReference('/api/storage/files/preview-proxies/...')` 返回 **true**（`selectPlaybackUrl.ts:117-139` 的 `LOCAL_MEDIA_PATH_PREFIXES` 含 `/api/storage/files/`），而 `_isPreviewOnlyReference` 只在最后兜底分支使用（`:261-263`）。也就是说：**如果素材的 `localResolvedUrl` 已经被污染成 preview-proxies 路径，`purpose:'export'` 也可能原样返回它**。推荐修复中需显式排除 `_isPreviewOnlyReference`（blob:、`/api/media/proxy`、`/api/storage/files/preview-proxies/`），不能只依赖 `purpose:'export'`。
  - **范围澄清（评审核验）**：上述 `local` 数组只读顶层 `m.localResolvedUrl`，**不读** `material.metadata?.localResolvedUrl`（后者只在 `_directLocalStorageCandidate`（`:208-216`）读取，且被 `_isDirectUploadStorageReference` 的 `DIRECT_UPLOAD_PREFIXES` 排除掉 `preview-proxies/` 与 `cached_materials/`）。因此本缺陷当前的污染形态（写进 `metadata.localResolvedUrl` 的 blob:/480p）不会经 `selectPlaybackUrl(export)` 的 `local` 分支泄出；但只要**顶层** `localResolvedUrl` 字段（`CompositionMaterialData` / 历史数据）或 `cacheUrl`/`url` 本身是预览源，该分支就会原样返回它（`isLocalMediaReference` 对 `/api/storage/files/preview-proxies/...` 为 true，`:117-139`）。另：`CompositionAdapter.selectCanonicalExportReference`（`CompositionAdapter.ts:90-102`）的 local 链含 `metadata.localResolvedUrl` 且只判 `isLocalMediaReference`，同样未过滤预览源——若污染被持久化会波及全时间轴导出；属同类隐患，可同批修，但不属本缺陷最小修复面。

**评审补充核验（代码级，2026-12 实读）**

- 缺陷 1：
  - `VideoCutModal` 的原始 `<video>` 绑定了 `onPlay={() => setIsPlaying(true)}` / `onPause={() => setIsPlaying(false)}`（`:473-474`），鼠标按钮和元素事件都会把状态同步；但 stale 监听闭包仍持注册时的 `isPlaying`，所以「再按空格仍走 play()」成立。
  - `WatermarkRemovalModal` 的 `<video>` 只绑 `onEnded={() => setIsPlaying(false)}`（`:537-546`），**无** `onPlay`/`onPause`，`isPlaying` 完全由 `handlePlayPause` 驱动；因此该弹窗第二次空格必然无法暂停，且 `play()` 被拒或任何外部暂停都会让状态漂移。
  - TDZ 确认：两个文件的键盘 `useEffect` 都声明在 `handlePlayPause` 之前（VideoCut `:118` vs `:156`；Watermark `:100` vs `:140`），直接往依赖数组加 `handlePlayPause` 会在渲染期抛 `ReferenceError`，必须先移动 effect（或改 ref 模式）。
  - 关联风险（超出缺陷 1 最小面，建议登记）：`VideoEditingInterface.tsx:484-529` 的全局空格处理只在 `coverOpenRef/effectsOpenRef` 时让路；`resolveGlobalSpaceAction` 仅在目标位于 `[aria-modal="true"]` 时 `yield`（`shortcutOwnership.ts:19, 87-96`）。而 `VideoCutModal`（`:435`）与 `WatermarkRemovalModal`（`:487`）的外层容器既无 `role="dialog"` 也无 `aria-modal="true"`（全文件 grep 无匹配），所以在弹窗内按空格时，全局时间轴播放/暂停也会被同时触发（两个 `document` 监听器都会执行，各自 `preventDefault`）。修复闭包时可顺手给两弹窗补 `role="dialog" aria-modal="true"`，或在全局空格处理里把这两个弹窗的打开状态纳入守卫。
  - `WatermarkRemovalModal` 的 `onClose` 由 `MaterialsPanel.tsx:1240-1246` 以内联函数传入（每次渲染新建），若按推荐把它放进依赖，会让 effect 在父组件每次渲染时重订阅一次——无害但可注释说明；`VideoCutModal` 的 `onClose` 是 `VideoEditingInterface.tsx:1369-1376` 的 `useCallback`，引用稳定。
- 缺陷 2：
  - 请求模型确认：`VideoCutRequest.normalized_source_ref = source_ref || video_url`（`video_models.py:754-790`），两者同时给出时必须规范化等价。
  - 后端确认：`resolve_media_reference(request.normalized_source_ref, material_id=..., allow_remote=False)`（`video_cut_service.py:47-52`）；`blob:` 在 `local_media_resolver.py:154-155` 直接抛 `LocalMediaResolveError`，外层 `cut_video_clips_to_local_storage` 捕获后返回 `success=False, message='Video cutting failed: unsupported media reference scheme: blob'`（`:107-115`）。
  - 「低码率」机制确认：`video_cut_service.py:206-220` 的 ffmpeg 参数固定 `-c:v libx264 -crf 23`（重编码但不改分辨率），且 `VideoCutClipResult` 的 `width/height` 取自输入探测结果 `video_info`（`:165-170`、`:300-301`）；输入是 480p 预览代理时输出与元数据都是 480p（`preview_proxy_service.py:106-139` 硬编码 `scale=854:480`、`-crf 28`）。
  - 数据来源确认：视频 `localProxyStatus='ready'` 的前置条件是 `previewProxyStatus === 'cached'`（`useLocalMaterialDownload.ts:429-448`），即后端 `cached_materials` 行已含本地文件；`useRemoteMaterialPrefetch` 在 ready 响应带 `local_url` 时回填 `cacheUrl`（`:395-428`），`local_url_for` 产出 `/api/storage/files/cached_materials/...`（`material_download_service.py:321-341`）。因此本缺陷复现场景下的素材通常已带 `cacheUrl`，修复后 `sourceRef` 取到它即可成功且为原码率。
  - 边界：若素材**只有**远程 `url`、无 `cacheUrl` 且未落盘（`cacheStatus` 非 ready），修复后 `sourceRef` 只能是原始 `https://...`，后端仍以 `remote media references are disabled` 拒绝（`local_media_resolver.py:210-212`）；这属于另一条前置条件，必须在后续修复/验收里明确处理（见评审结论）。

**现有测试冲突**
- `src/components/video/components/VideoCutModal/__tests__/VideoCutModal.localPreview.test.tsx:32-35` 用源码正则断言 `localResolvedUrl:\s*videoSource` 存在——即把**缺陷行为**固化成了契约。修复缺陷 2 时必须同步修改该断言（改为断言导出源不是 `videoSource` / 来自 export-purpose 选源），否则正面冲突。
- 水印弹窗与剪切弹窗目前**没有**针对空格键切换行为的测试（`WatermarkRemovalModal/__tests__` 不存在）。建议修复时补一个针对键盘切换的最小回归测试。

## 影响面

### 缺陷 1
- **受影响功能**：`VideoCutModal`（素材库 → 剪切素材）与 `WatermarkRemovalModal`（素材库 → 去除水印）的**键盘空格播放/暂停**（以及 Esc 关闭的闭包在极端情况下同样陈旧，但 Esc 无状态依赖影响较小）。
- **受影响用户**：所有使用这两个弹窗、习惯用空格控制预览播放的用户；Mac/Windows 均受影响。
- **未受影响**：鼠标点击播放按钮（每次渲染拿最新回调）；视频加载、时间轴拖动、切片创建、水印区域选择与提交（不走该闭包）。
- **同类风险点**：`MediaPreviewModal.tsx:65-94` 的键盘监听（同一 stale 闭包模式），影响面为素材/媒体预览弹窗的空格播放。

### 缺陷 2
- **受影响功能**：素材库「剪切素材」对**远程视频素材**的切片导出（`handleExportClips`，`VideoEditingInterface.tsx:1379-1437`）。当该素材命中本地预览代理（`localProxyStatus='ready'`，默认开启）或 480p 预览代理（`previewProxyStatus='cached'`）时，后端收到的是预览源而不是原始/缓存源。
- **典型受害素材**：Pexels/其他搜索来源的远程视频、YouTube 落盘前的远程素材，以及任何 `url` 为远程地址、`cacheUrl` 尚未写入的素材。
- **表现**：
  1. `blob:` 对象 URL 进入请求体 → 后端 `unsupported media reference scheme: blob` → 切片全部失败（占位素材被丢弃，界面提示切分失败）。
  2. 480p 预览代理 URL 进入请求体 → 切出的切片是 480p 低码率文件（分辨率/码率下降），且缩略图/时长基于低码率片生成，下游合成导出画质被拉低。
  3. 若远程素材没有任何预览代理且未落盘 → 原始 `https://...` 直接进后端，命中 `remote media references are disabled`（`video_cut_service.py:50` `allow_remote=False`），同样失败。
- **未受影响**：已本地直传的素材（`isDirectLocalMaterial` 为真时解析器不做 localProxy/previewProxy 前置，`resolveSequencePlaybackUrl.ts:102,110,129` 的 `!directLocal` 守卫，`videoSource` 即本地存储 URL）；已落盘 `cacheUrl` 且无预览代理的远程素材。
- **附带**：缺陷 2 的写回点也已被 `video-export-packaged-desktop-loopback-ssrf` 诊断记录为绝对同源 URL 的一个来源（尽管该回调不直接持久化素材，若后续有人把 `onExportClips` 传入对象写回素材列表/自动保存，会把预览 URL 永久落库）。

## 候选修复方案（对比表）

### 缺陷 1（空格键闭包过期）

| 方案 | 做法 | 改动范围 | 风险 | 工作量 | 评价 |
|---|---|---|---|---|---|
| **A. 把 `handlePlayPause` 纳入监听 effect 依赖（并把 effect 移到回调定义之后）** | 将 `VideoCutModal.tsx:118-132` 的依赖改为 `[isOpen, handlePlayPause, onClose]`（Watermark 同理：`[isOpen, isProcessing, handlePlayPause, onClose]`）。注意当前代码里 effect 在 `handlePlayPause` 定义之前（`:118` vs `:156`），deps 数组会命中 TDZ `ReferenceError`，所以必须把 effect 挪到 `handlePlayPause` 定义之后（或改为 ref 模式）。 | 2 个文件、每个文件移动 1 段 effect + 改依赖数组 | 低；每次 `isPlaying` 切换重新注册监听，开销可忽略 | 小 | 最小且直接消除 stale 闭包；推荐 |
| **B. `handlePlayPause` 不再依赖 `isPlaying`，改读 `<video>` 真实状态** | `handlePlayPause` 内 `const el = ref.current; if (el.paused) el.play() else el.pause()`，稳定化回调（依赖 `[]`），状态由 `onPlay`/`onPause` 同步（水印弹窗需补 `onPlay`/`onPause` 到 `<video>`）。仍需把 effect 依赖改为 `[isOpen, handlePlayPause]`（或保持 `[isOpen]` 因为回调已稳定、不会过期）。 | 2 个文件、回调逻辑 + 水印弹窗 `<video>` 事件 | 中低；需确认 `play()` Promise 拒绝路径与 `isProcessing` 守卫；水印弹窗新增 onPlay/onPause 可能与 `setIsPlaying` 互相覆盖（需以元素事件为准） | 小 | 更健壮，消除「状态与元素不同步」的二层根因；但仍要处理依赖/顺序 |
| **C. `handlePlayPauseRef` 存最新回调** | `const ref = useRef(handlePlayPause); ref.current = handlePlayPause;` 监听内调用 `ref.current()`，effect 依赖保持 `[isOpen, isProcessing]` 不变。 | 2 个文件、各加 1 个 ref 并在监听里改调用 | 低；不重订阅 | 小 | 可行，但多引入一个 ref；对后来者不如 A 直观 |

### 缺陷 2（预览源写入 localResolvedUrl）

| 方案 | 做法 | 改动范围 | 风险 | 工作量 | 评价 |
|---|---|---|---|---|---|
| **A. `VideoCutModal` 导出回调不再写预览源，改用后端安全的导出源** | 在 `VideoCutModal.tsx:301-308` 用 `selectPlaybackUrl(material, { purpose: 'export' })`（或显式候选链 `cacheUrl → metadata.localResolvedUrl(非预览) → serverUrl → url`，过滤 `blob:` / `/api/media/proxy` / `preview-proxies/`）计算 `exportSource` 写入或保留原 `localResolvedUrl`；`videoSource` 仍仅用于预览 `<video>`。 | `VideoCutModal.tsx` 1 个文件（+ 导入 `selectPlaybackUrl`、过滤预览源） | 低-中；需处理 `selectPlaybackUrl` export 分支对 `preview-proxies/` 路径不设防的缺陷（见上文附带发现），要么在调用侧过滤，要么同步修 `selectPlaybackUrl.ts` | 小 | **推荐主改点**：从源头切断预览源进入导出回调 |
| **B. 父组件 `handleExportClips` 侧防御：用 export 选源并剔除预览源** | `VideoEditingInterface.tsx:1395-1400` 不再直接信任 `metadata.localResolvedUrl`：若它是 `blob:` / `/api/media/proxy` / `/api/storage/files/preview-proxies/` 则跳过，回退到 `cacheUrl || serverUrl || url`；或直接调用统一的 export-purpose 选源函数。 | `VideoEditingInterface.tsx` 1 个文件（+ 抽一个共享纯函数便于测试） | 低；兼容历史已污染素材（项目持久化里可能已有旧数据） | 小 | 与 A 互补；建议与 A 一起做（双保险，且能兜住旧数据） |
| **C. 后端放宽 `allow_remote=True` 或接受 `blob:`** | 修改 `video_cut_service.py:50` 允许远程 URL 下载；`blob:` 本质是浏览器内存地址，后端不可能解析，必须在前端拦截。 | 后端服务 + 安全面（SSRF 风险） | 高：直接打开远程下载口子，需重新评估 URL guard；且无法解决 `blob:` | 中 | 不推荐；`blob:` 在后端永远不可用，只能前端修 |

## 推荐修复

> 评审核验说明：本节为原诊断节点的推荐方案；文末 `## 评审结论` 为最终裁定。两者不一致处（选源统一为 `selectPlaybackUrl(export)`、水印弹窗补 `onPlay/onPause` 由可选升为必须、补充前置条件与遗留边界）以 `## 评审结论` 为准。

### 缺陷 1 推荐：方案 A（依赖数组修复 + 定义顺序调整）
- 依据：根因就是监听 effect 的依赖数组漏了 `handlePlayPause`（`VideoCutModal.tsx:132` `[isOpen]`、`WatermarkRemovalModal.tsx:117` `[isOpen, isProcessing]`），而 `handlePlayPause` 是 `useCallback([isPlaying])`（`:156-165` / `:140-149`）。把回调加入依赖后，每次 `isPlaying` 变化都会重建监听，按空格必然拿到最新回调；这是矛盾最小的改动。
- 落地要点：
  1. 将 `VideoCutModal.tsx:117-132` 的键盘 effect 移到 `handlePlayPause` 定义（`:156-165`）之后，依赖改为 `[isOpen, handlePlayPause, onClose]`（`isOpen` 守卫仍保留）。
  2. `WatermarkRemovalModal.tsx:99-117` 同样移到 `handlePlayPause`（`:140-149`）之后，依赖改为 `[isOpen, isProcessing, handlePlayPause, onClose]`。
  3. **必须**（评审升级，原为可选）：同时为 `WatermarkRemovalModal` 的 `<video>` 补 `onPlay={() => setIsPlaying(true)}` / `onPause={() => setIsPlaying(false)}`（对齐 `VideoCutModal.tsx:473-474`），让 UI 状态以元素实际事件为准，消除「`play()` 被拒/外部暂停后状态漂移 → 即使闭包新鲜仍无法正确切换」的隐患。
  4. （可选、同批或单独登记）`MediaPreviewModal.tsx:65-94` 同步修依赖 `[isOpen, material, handlePlayPause]`（其 `handlePlayPause` 在 `:161` 定义，同样需调整顺序）。
- 为何不选 B/C：B 改动更大且要处理 Promise 拒绝与新增事件同步；C 多一个 ref 不改变「依赖应该声明完整」这个本质。A 是 React 官方推荐的最小正确修法。

### 缺陷 2 推荐：方案 A + B 联动（前端双端封堵，最小面）
- **主改 `VideoCutModal.tsx`（方案 A）**：
  - 新增导出专用源（不依赖 `videoSource`），按「原始/落盘优先、预览源永不入选」的顺序选取：
    1. `material.cacheUrl`（若为本地/同源有效引用）
    2. `material.metadata?.localResolvedUrl`（若**不是**预览源：不以 `blob:` 开头、不含 `/api/media/proxy`、不含 `/api/storage/files/preview-proxies/`）
    3. `material.serverUrl`
    4. `material.url`（同样是远程原始 URL；后端是否接受由后续决策决定，但至少不应发 `blob:`）
  - **单一真源（评审裁定）**：不要另立 `cacheUrl → metadata.localResolvedUrl → serverUrl → url` 这套顺序；改用 `selectPlaybackUrl(material, { purpose: 'export' })` 作为剪切与全片导出共用的唯一选源函数（与 `videoExportItems.ts:161,187`、`CompositionAdapter` 的既有导出语义一致，且保持相对路径约定）。`VideoCutModal.tsx:301-308` 删除 `localResolvedUrl: videoSource` 写回、原样传 `material`，选源统一放在 `VideoEditingInterface.tsx:1395-1400`。
  - `videoSource` 仍保留用于 `<video src>`（`:469`, `:650`），预览行为不变。
- **补强 `selectPlaybackUrl.ts`（small fix，可选但强烈建议）**：`local` 候选链（`:252-257`）与 `directLocal` 分支前增加 `_isPreviewOnlyReference` 过滤，使 `purpose:'export'` 真正满足其注释承诺「preview-only 永不输出」。
- **父组件兜底（方案 B）**：`VideoEditingInterface.tsx:1395-1400` 的 `sourceRef` 用同一 export-purpose 选源函数，或至少过滤预览源后再回退 `cacheUrl → url → serverUrl`，兜住历史已把预览 URL 写进 `metadata.localResolvedUrl` 的素材。
- **测试同步**：更新 `VideoCutModal.localPreview.test.tsx:32-35`（去掉 `localResolvedUrl:\s*videoSource` 的契约断言，改为断言导出源不使用 `videoSource` / 导出源经 export 选源），并新增断言：`blob:` 与 `preview-proxies/` 不得写入导出 `localResolvedUrl`。
- 为何不选 C：`blob:` 是浏览器进程内对象 URL，后端无任何办法读取，必须在渲染端拦截；放宽后端 `allow_remote` 会带来 SSRF/网络依赖等更大风险，也解决不了 `blob:`。

## 结论

两个缺陷均已定位到具体代码位置并有充分代码证据：
1. 空格键失效 = `VideoCutModal.tsx:118-132`（依赖 `[isOpen]`）与 `WatermarkRemovalModal.tsx:100-117`（依赖 `[isOpen, isProcessing]`）的键盘监听闭包没有随 `isPlaying` 更新（`handlePlayPause` 在 `:156-165` / `:140-149` 依赖 `isPlaying`）。推荐把 `handlePlayPause` 加入依赖并调整定义顺序。
2. 剪切源错误 = `VideoCutModal.tsx:72-88` 算出带预览偏好的 `videoSource`（`resolveSequencePlaybackUrl.ts:110-146` 将 `blob:` / 480p 预览代理置于最前），在 `:301-308` 把它写回 `metadata.localResolvedUrl`，父组件 `VideoEditingInterface.tsx:1395-1409` 第一顺位取用并作为 `source_ref/video_url` 发后端；后端 `local_media_resolver.py:154-155, 210-212` 拒绝 `blob:`/远程，且对同源 preview-proxies 路径会解析到 480p 文件导致低码率输出。推荐在 `VideoCutModal` 改为写入 export 专用源（排除预览源），并在 `selectPlaybackUrl` export 分支与父组件 `handleExportClips` 同步过滤，更新冲突测试 `VideoCutModal.localPreview.test.tsx:32-35`。

## 评审结论

### 一、证据链审计结论
- **缺陷 1：证据成立，无遗漏反例。** 两处监听 effect 的依赖数组确实漏了 `handlePlayPause`（`VideoCutModal.tsx:132` `[isOpen]`、`WatermarkRemovalModal.tsx:117` `[isOpen, isProcessing]`），`handlePlayPause` 确实依赖 `isPlaying`（`VideoCutModal.tsx:156-165` `[isPlaying]`、`WatermarkRemovalModal.tsx:140-149` `[isPlaying, isProcessing]`），且两处 effect 都在回调声明之前（直接加依赖会 TDZ 报错）。已核验 `watermark` 弹窗 `<video>` 只绑 `onEnded`、无 `onPlay/onPause`（`:537-546`），现象可完全复现。审阅补充确认了一个新问题（弹窗缺 `aria-modal` 导致全局空格同时生效），已记入补充核验，但不改变根因。
- **缺陷 2：证据成立，需补两处边界与一处范围澄清。** 调用链 `VideoCutModal.tsx:72-88` → `resolveSequencePlaybackUrl.ts:110-146` → `VideoCutModal.tsx:301-308` → `VideoEditingInterface.tsx:1395-1409` → `local_media_resolver.py:154-155/157-160/210-212` 逐段实读一致；后端确实 `allow_remote=False`，同源 preview-proxies 文件确实可被解析到 480p 文件且被 `-crf 23` 原分辨率重编码。需补充的边界：① `localProxyStatus='ready'` 只发生在时间轴引用且 `previewProxyStatus='cached'` 的素材上；② 480p 路径仅在 loopback host 下成立（非 loopback 同源 URL 同样被拒）；③ `selectPlaybackUrl(export)` 的 `local` 分支只读顶层 `localResolvedUrl`，不读 `metadata.localResolvedUrl`，所以当前污染形态不经该分支泄出，但该分支本身仍对顶层预览源不设防。
- **结论：不需要推翻原报告；推荐的修复方向正确。** 本评审在细化后给出一套最终方案（与报告结论的 3 处差异见文末）。

### 二、最终推荐修复（单一方案）

#### 缺陷 1（两弹窗空格键切换）
采用报告中的**方案 A**，并在两个弹窗做同一组最小改动：
1. 把键盘监听的 `useEffect` 移到 `handlePlayPause` 定义之后（消除 TDZ；`VideoCutModal.tsx:117-132` 移到 `:156-165` 之后、`WatermarkRemovalModal.tsx:99-117` 移到 `:140-149` 之后）。
2. 补全依赖：`VideoCutModal` → `[isOpen, handlePlayPause, onClose]`；`WatermarkRemovalModal` → `[isOpen, isProcessing, handlePlayPause, onClose]`（保留原有 `isOpen` / `isProcessing` 守卫）。
3. **必须**为 `WatermarkRemovalModal` 的 `<video>` 补 `onPlay={() => setIsPlaying(true)}` / `onPause={() => setIsPlaying(false)}`（与 `VideoCutModal.tsx:473-474` 对齐），令 `isPlaying` 以元素真实状态为准。只修依赖数组而不同步元素事件时，`play()` 被自动播放策略拒绝或任何外部暂停后状态仍会漂移，验收「反复正确切换」不完整（这是本评审相对原报告把该步由「可选」升为「必须」的依据）。
4. `MediaPreviewModal.tsx:65-94` 的同型 stale 闭包（`handlePlayPause` 在 `:161-174` 同样依赖 `isPlaying`，effect 依赖 `[isOpen, material]`；无 `onPlay/onPause`）不并入本次最小修复，单独登记。原因：其 `material` 引用稳定时才复现，且该弹窗有自己的播放状态模型，混改会扩大回归面。
5. 不选方案 B/C 的理由不变：B 要同时改回调语义、Promise 拒绝路径和事件同步，改动面大于依赖修复；C 只换一种写法（ref）而不解决「依赖不完整」与元素状态漂移，且增加间接层。A 是 React 推荐的声明式最小正确修法。

#### 缺陷 2（预览源写回 localResolvedUrl）
采用**「弹窗停止写回 + 统一 export 选源 + export 选源补漏」**三件一组，改动点严格限定在 3 个文件：
1. `VideoCutModal.tsx:301-308`：**删除 `localResolvedUrl: videoSource`**，导出回调原样传 `material`（不覆盖 `metadata.localResolvedUrl`）。`videoSource` 继续只用于两处 `<video src={videoSource}>`（`:469`、`:650`）的预览，预览行为完全不变。
2. `selectPlaybackUrl.ts` 的 `purpose === 'export'` 分支（`:239-264`）：在 `directLocal` 返回前与 `local` 候选链加 `!_isPreviewOnlyReference(candidate)` 过滤（`_isPreviewOnlyReference` 已存在 `:219-228`），使其真正兑现注释「preview-only blob/proxy URLs are never exported」。
3. `VideoEditingInterface.tsx:1395-1400`：`sourceRef` 改为 `selectPlaybackUrl(originalMaterial, { purpose: 'export' })`（先 `await import` 或顶部导入，两者任一；空串时沿用现有报错路径），删掉手写的 `metadata.localResolvedUrl || cacheUrl || url || serverUrl` 链。这样「剪切源」与「全时间轴合成导出源」（`videoExportItems.ts:161,187`、`CompositionAdapter`）共用同一真源。
4. 测试同步：`VideoCutModal.localPreview.test.tsx:32-35` 的 `expect(src).toMatch(/localResolvedUrl:\s*videoSource/)` 断言**删除/反向**（断言源码不再出现 `localResolvedUrl: videoSource`），保留 `resolvedSourceKind` 日志断言；为 `selectPlaybackUrl(export)` 增补「顶层 `localResolvedUrl` / `cacheUrl` 为 blob: 或 preview-proxies 时不返回它」的用例；为空格切换增补最小回归测试（沿用仓库对复杂组件用源码正则断言的惯例，或针对抽出的纯函数单测）。
5. 不选「后端放宽 `allow_remote=True`」：`blob:` 是浏览器进程内对象 URL，后端永远无法解析；放宽远程还会引入 SSRF/网络依赖且破坏本地化边界。不选只在 `VideoCutModal` 里另写一套候选顺序：会产生两套选源优先级，和现有导出路径漂移（见下）。

### 三、遗留边界（必须在后续节点或新条目中跟踪，不得视为本次验收已覆盖）
1. **未落盘且无 `cacheUrl` 的远程素材**：修复后选源给到的是原始 `https://...`，后端仍以 `remote media references are disabled` 拒绝（`local_media_resolver.py:210-212`）。验收标准里「远程素材……剪切成功且输出为原码率」对这类素材不成立；建议后续确保剪切前素材已缓存（`cacheStatus==='ready' && cacheUrl`）或给出明确的「请先缓存/下载」提示，**不得**为此放宽 `allow_remote`。对本缺陷的典型复现（已 cached / 已 `localProxyStatus='ready'`、带 `cacheUrl` 的素材），修复后即可成功且为原码率。
2. **弹窗缺 `role="dialog" aria-modal="true"`**：导致 `VideoEditingInterface` 的全局空格处理在弹窗内同时触发时间轴播放开关（见补充核验）；修复缺陷 1 时顺手补属性或在全局空格守卫里让路。
3. 同类未过滤/同型闭包：`CompositionAdapter.selectCanonicalExportReference`（`CompositionAdapter.ts:90-102`）未过滤预览源；`MediaPreviewModal.tsx:65-94` 同型 stale 闭包。

### 四、与原报告的差异（评审裁定）
1. 缺陷 2 选源优先级统一为 `selectPlaybackUrl(material, { purpose: 'export' })`，不再采用报告候选表另列的 `cacheUrl → metadata.localResolvedUrl → serverUrl → url` 顺序（避免与全片导出路径两套语义）。
2. 缺陷 1 中水印弹窗补 `onPlay/onPause` 由「可选」升为「必须」。
3. 补充三条前提/边界（本地 blob 的前置条件、480p 路径的 loopback 前提、未落盘远程素材仍被后端拒绝），并新增一条并列风险（弹窗无 `aria-modal` 引起的空格串扰）。

## 实施过程发现的方案缺陷

> 本节由修复实施节点（Subtask #2）追加。推荐修复整体成立、按「评审结论 · 二、最终推荐修复」三件一组落地；以下为实施中实测发现、必须一并处理的问题。

1. **`selectPlaybackUrl` 的 export 兜底链存在 `undefined` 短路（既有缺陷，被本次修复放大）。**
   - 位置：`src/components/video/lib/selectPlaybackUrl.ts` 导出分支末行 `[m.serverUrl, m.url].find(candidate => !_isPreviewOnlyReference(candidate))`。
   - 现象：`_isPreviewOnlyReference(undefined)` 返回 `false`，`!false` 为 `true`，`find` 命中第一个元素 `undefined` 并停止 → 整个函数返回 `''`，**根本不会再检查 `m.url`**。
   - 影响：本次按评审结论把 `VideoEditingInterface.handleExportClips` 的 `sourceRef` 改为 `selectPlaybackUrl(originalMaterial, { purpose: 'export' })` 后，任何「无 `serverUrl`、只有远程 `url`」的素材会拿到空 `sourceRef`（原先手写链至少会退到 `url`），比修复前更糟。
   - 处置：同处补 `!!candidate &&` 守卫（`candidate => !!candidate && !_isPreviewOnlyReference(candidate)`），并在 `selectPlaybackUrl.test.ts` 增加 `proxyOnly` 用例（顶层 `localResolvedUrl` 为 preview-proxies、无 `cacheUrl`/`serverUrl` → 回退到 `https://...` 原始 `url`）锁定该行为。

2. **`sourceRef` 同时套 `stripLocalOrigin()`。**
   - 评审结论写法为 `selectPlaybackUrl(originalMaterial, { purpose: 'export' })`；实施时为与既有导出收敛点 `videoExportItems.ts:161,187` 的约定一致（导出请求体不得含 loopback 绝对 URL，见 `docs/diagnoses/video-export-packaged-desktop-loopback-ssrf`），写成 `stripLocalOrigin(selectPlaybackUrl(..., { purpose: 'export' }))`。对已是相对路径/远程 URL 的值是幂等无副作用的，不改变选源优先级。

3. **确认评审结论所述「水印弹窗补 `onPlay/onPause`」为必须项，且按最小面加入。**
   - `WatermarkRemovalModal` 的 `<video>` 原来只有 `onEnded={() => setIsPlaying(false)}`，`isPlaying` 完全由 `handlePlayPause` 自身驱动；仅补依赖数组后，`play()` 被自动播放策略拒绝或外部暂停仍会让状态漂移。已补 `onPlay/onPause` 两行。

4. **缺陷 1 的「defect 2 写回点」删除后，`VideoCutModal` 的导出回调参数变为原样 `material`。**
   - 无其他调用方依赖旧写回（全仓 grep `localResolvedUrl: videoSource` 仅命中旧测试断言；`onExportClips` 只有一个父组件调用点 `VideoEditingInterface.tsx:2511`）。旧测试 `VideoCutModal.localPreview.test.tsx:32-35` 已按评审结论反向更新为「不得出现 `localResolvedUrl: videoSource`，且导出回调原样传 `material`」。

5. **新增回归测试。**
   - `src/components/video/components/VideoCutModal/__tests__/VideoCutModal.localPreview.test.tsx`：改用反向断言 + 键盘监听 effect 依赖/定义顺序断言。
   - `src/components/video/components/WatermarkRemovalModal/__tests__/WatermarkRemovalModal.spaceToggle.test.tsx`（新文件）：水印弹窗监听 effect 依赖 `[isOpen, isProcessing, handlePlayPause, onClose]`、位于 `handlePlayPause` 之后、`<video>` 有 `onPlay/onPause`。
   - `src/components/video/lib/__tests__/selectPlaybackUrl.test.ts`：新增 `export never emits a preview-only top-level localResolvedUrl` 用例。


## 代码评审（Subtask #3）

> 本节由代码评审与提交节点追加。逐项对照评审结论与实施记录复核 diff，直接把发现的问题改在源码里，随后只暂存与本次修复相关的文件。

### 一、缺陷 1（空格键闭包过期）复核
- `VideoCutModal.tsx`：键盘监听 `useEffect` 已移到 `handlePlayPause`（`useCallback(..., [isPlaying])`）之后，依赖为 `[isOpen, handlePlayPause, onClose]`（保留 `if (!isOpen) return;` 守卫），消除 TDZ 且随 `isPlaying` 变化重订阅。
- `WatermarkRemovalModal.tsx`：监听 effect 移到 `handlePlayPause` 之后，依赖为 `[isOpen, isProcessing, handlePlayPause, onClose]`；`<video>` 已补 `onPlay={() => setIsPlaying(true)}` / `onPause={() => setIsPlaying(false)}`，与 `VideoCutModal` 对齐。
- 结论：直接消除根因（依赖不完整导致的 stale 闭包），不是掩盖症状；两处改动形态一致，无相邻路径回归。

### 二、缺陷 2（预览源写入 localResolvedUrl）复核
- `VideoCutModal.tsx`：导出回调改为 `onExportClips(clips, material)`，`metadata.localResolvedUrl: videoSource` 写回已删除；`videoSource` 仍只用于两处 `<video src={videoSource}>` 预览，预览行为不变。
- `selectPlaybackUrl.ts`（`purpose === 'export'` 分支）：`directLocal` 与 `local` 候选链均加 `!_isPreviewOnlyReference(...)` 过滤，真正兑现注释「preview-only blob/proxy URLs are never exported」；并修复兜底链 `[m.serverUrl, m.url].find(...)` 的 `undefined` 短路（补 `!!candidate &&`），否则仅有远程 `url` 的素材会拿到空串。
- `VideoEditingInterface.tsx`：`sourceRef` 改为 `stripLocalOrigin(selectPlaybackUrl(originalMaterial, { purpose: 'export' }))`，与 `videoExportItems.ts` 的导出选源/相对化约定统一；不再第一顺位读 `metadata.localResolvedUrl`。
- 结论：后端收到的剪切源只会是原码率落盘源（`cacheUrl`/直传本地存储）或原始远程 URL，`blob:`/`/api/media/proxy`/`preview-proxies/` 均不可能泄出。

### 三、评审期修正与补充
1. **清理：两弹窗键盘 `handleKeyDown` 内各有一行仅含空格的尾随空白**（`git diff --check` 报 `trailing whitespace`）。已删除，`git diff --check` 恢复干净。
2. **补齐父组件剪切源回归测试**：此前只有 `selectPlaybackUrl` 与两个弹窗的测试，`VideoEditingInterface.handleExportClips` 的 `sourceRef` 选源本身无断言。已在 `src/components/video/__tests__/VideoEditingInterface.clipCut.test.ts` 增加用例：断言 `handleExportClips` 内出现 `stripLocalOrigin(selectPlaybackUrl(originalMaterial, { purpose: 'export' }))`，且不再出现 `metadata?.localResolvedUrl`。
3. **确认测试契约已同步**：`VideoCutModal.localPreview.test.tsx` 已把旧的 `localResolvedUrl: videoSource` 契约反向，并补键盘监听 effect 依赖/定义顺序断言；`WatermarkRemovalModal.spaceToggle.test.tsx`（新文件）覆盖依赖数组、定义顺序与 `onPlay/onPause`；`selectPlaybackUrl.test.ts` 覆盖顶层 `localResolvedUrl` 被 `blob:`/`preview-proxies/` 污染时不外泄，以及 `proxyOnly` 回退到远程 `url`。

### 四、评审后验证
- 相关测试（`VideoCutModal.localPreview.test.tsx`、`WatermarkRemovalModal.spaceToggle.test.tsx`、`selectPlaybackUrl.test.ts`、`VideoEditingInterface.clipCut.test.ts`）：4 文件 35 用例全绿。
- `src/components/video` 全目录：427 测试文件 / 3567 用例全绿。
- `npx tsc --noEmit` 输出中无 `VideoCutModal` / `WatermarkRemovalModal` / `selectPlaybackUrl` / `VideoEditingInterface` 相关报错（剩余报错均为既有诊断目录复现件与无关的 SkillRouter 测试，未纳入本提交）。
- `git diff --check` 对本次改动文件无空白问题。

### 五、未纳入本次提交的既有边界（沿用评审结论，不阻塞验收）
- 未落盘且无 `cacheUrl` 的远程素材：选源给到原始 `https://...`，后端仍以 `remote media references are disabled` 拒绝（`allow_remote=False`）；属既有前置条件，不放宽后端。
- 两弹窗仍缺 `role="dialog" aria-modal="true"`（全局空格可能在弹窗内同时触发时间轴播放）；同类未过滤点 `CompositionAdapter.selectCanonicalExportReference`、`MediaPreviewModal` 的同型 stale 闭包；均属遗留条目，按评审结论不在本次最小修复面内。
