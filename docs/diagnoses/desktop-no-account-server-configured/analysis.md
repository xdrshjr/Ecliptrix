# 诊断报告：Windows 安装版启动即报 "This installation has no account server configured."

- **Bug 标识**: `desktop-no-account-server-configured`
- **诊断阶段**: Subtask #0「问题定位与分析」（本节点只做定位与分析，不写修复代码、不 `git commit`）
- **涉及版本**: `desktop/release/Ecliptrix-Setup-1.0.1.exe`（打包时间 2026-12-21T05:27Z，`win-unpacked/resources/app.asar` 2026-12-21T05:18Z）
- **相关模块**: `desktop/main/auth*.js`（桌面身份闸门）、`desktop/main/config.js`、`desktop/scripts/env.template.desktop`、`src/components/auth/*`、`src/contexts/SessionContext.tsx`

---

## 1. 问题描述（Problem Description）

用户反馈原文：

> 这个项目，这是一个【Electron项目】的项目，现在使用安装版本，在 windows 安装以后，会发生报错，
> # 报错
> This installation has no account server configured.

即：**在 Windows 上用 NSIS 安装包全新安装 Ecliptrix 1.0.1 后，首次启动不会进入编辑工作台，而是被身份闸门（identity gate）拦在阻断屏（`AuthBlocker`），屏幕标题就是英文（或中文）文案
`This installation has no account server configured.` / `本次安装尚未配置账号服务器。`。**

阻断屏下方还能看到「使用本地管理员登录」（破窗）入口和一个「重试」按钮；但**重试按钮对这个原因永远无效**（它只是重新读一次 `auth:status`，主进程并不会重新读配置或重新判定），而界面上**没有任何可以先填写账号服务器地址的入口**。也就是说：普通用户拿到安装包、安装、双击启动，第一屏就是一个看起来像「应用坏了」的报错，而不是一个可完成的首次配置流程。

和产品定位的冲突也很明显：仓库根 `README.md:47`、`README.md:63` 仍然写着「There is no account, no login, no subscription … the app opens straight into the editing workspace」——用户预期开箱即用，实际体验却是开箱即被阻断。

---

## 2. 复现步骤（Reproduction Steps）

### 2.1 源码层最小复现（数秒必现，无需安装包）

在仓库根 `M:/takoAI/Ecliptrix` 执行下面这条纯 Node 命令：它完全按照安装版首启的路径，用全新的临时 `userData` 目录跑一遍
`initUserData()`（生成 `desktop-config.json` 与 `.env`）→ `readAuthConfig()` → `decideStartup()`：

```bat
node -e "const fs=require('fs'),os=require('os'),path=require('path');const {initUserData}=require('./desktop/main/config.js');const {readAuthConfig}=require('./desktop/main/authConfig.js');const {decideStartup}=require('./desktop/main/authPolicy.js');const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ecl-repro-'));const {config}=initUserData({userDataPath:tmp,appVersion:'1.0.1',envTemplatePath:path.resolve('desktop/scripts/env.template.desktop')});console.log(fs.readFileSync(path.join(tmp,'desktop-config.json'),'utf-8'));const auth=readAuthConfig({config,env:{ECLIPTRIX_AUTH_GATE:'on'},isDev:false,userDataPath:tmp,hostname:os.hostname(),appVersion:'1.0.1'});console.log('serverUrl=',JSON.stringify(auth.serverUrl));console.log(decideStartup({session:null,now:Date.now(),config:auth,heartbeat:null}));fs.rmSync(tmp,{recursive:true,force:true});"
```

**本机实测输出（2026-12-21 复现）**：

```json
{
  "schemaVersion": 1,
  "localAdmin": { "username": "admin", "password": "adminjr", "enabled": true },
  "auth": { "accountServerUrl": "", "offlineGraceDays": 7 },
  "frontendPort": 18320,
  "backendPort": 18321,
  "windowBounds": null,
  "lastRunVersion": "1.0.1"
}
env template ACCOUNT_SERVER_URL line: ACCOUNT_SERVER_URL=
authConfig.serverUrl= "" gateEnabled= true
decideStartup= { state: 'blocked', source: null, reason: 'server-not-configured' }
```

输出最后一行 `{ state: 'blocked', reason: 'server-not-configured' }` 就是渲染层显示
`This installation has no account server configured.` 的直接输入。

### 2.2 安装包内取证（证明发布的 1.0.1 安装包带着这个缺陷）

无需解压安装包，直接读 `desktop/release/win-unpacked/resources/app.asar` 的 asar 头并取出两个文件的内容：

```bat
node -e "const fs=require('fs');const d=fs.readFileSync('desktop/release/win-unpacked/resources/app.asar');const hs=d.readUInt32LE(4),jl=d.readUInt32LE(12);const h=JSON.parse(d.subarray(16,16+jl).toString());const base=8+hs;const g=(p)=>{let c=h;for(const x of p.split('/'))c=c.files[x];return c};for(const p of ['main/config.js','scripts/env.template.desktop']){const e=g(p);const t=d.subarray(base+Number(e.offset),base+Number(e.offset)+e.size).toString();t.split(/\r?\n/).forEach(l=>{if(/accountServerUrl|ACCOUNT_SERVER_URL|ECLIPTRIX_AUTH_GATE/.test(l))console.log(p+' :: '+l.trim())})}"
```

**本机实测输出（节选）**：

```
main/config.js :: auth: { accountServerUrl: '', offlineGraceDays: 7 },
scripts/env.template.desktop :: ACCOUNT_SERVER_URL=
scripts/env.template.desktop :: ECLIPTRIX_AUTH_GATE=on
```

即安装包里打包进去的默认配置与首次启动模板里，**账号服务器地址两处都是空字符串**。

### 2.3 端到端复现（用户路径）

1. Windows 上运行 `Ecliptrix-Setup-1.0.1.exe` 安装；
2. 首次启动（`%APPDATA%\Ecliptrix\` 不存在）→ `initUserData()` 写入 `desktop-config.json`（其中 `auth.accountServerUrl` 为 `""`）并复制 `.env`（其中 `ACCOUNT_SERVER_URL=`）；
3. 主进程 `startIdentityGate()` → `readAuthConfig()` 得到 `serverUrl = ""`；
4. `decideStartup()` 命中第 2 行 → `blocked / server-not-configured`；
5. `SessionGate` 渲染 `AuthBlocker`：主标题 `This installation has no account server configured.`，主按钮「重试」、下方「使用本地管理员登录」；
6. 点击「重试」→ `SessionContext.retry()` 只把 `auth:status` 再读一遍 → 仍是 `blocked / server-not-configured`，无任何变化。

> 断言对照：`desktop/main/authPolicy.test.js:82-91`（`row 2: no server url → blocked / server-not-configured`）与 `desktop/scripts/auth-smoke.js:552-555`（`empty ACCOUNT_SERVER_URL → blocked / server-not-configured`）都把这一结果当作**预期行为**钉死了——所以这不是实现走样，而是**产品配置的默认态与「开箱即用」目标冲突**。

---

## 3. 根因分析（Root Cause Analysis，含证据）

### 3.1 一句话根因

> **身份闸门（identity gate）的默认状态被设计成「未配置账号服务器 = 阻断」，而安装包里没有任何东西把「开箱时该连的账号服务器」放进 `desktop-config.json` 或 `.env` 模板默认值里：
> `desktop/main/config.js:29` 写入 `accountServerUrl: ''`，`desktop/scripts/env.template.desktop:101` 是 `ACCOUNT_SERVER_URL=`（空），`desktop/main/authConfig.js:16` 的兜底 `DEFAULT_SERVER_URL` 也是 `''`。三者全空 → `authPolicy.js:133-136` 第 2 行判定 `blocked / server-not-configured` → `AuthBlocker` 把 `server-not-configured` 翻成
> `This installation has no account server configured.`（`src/lib/i18n.ts:8852`）。**

其次，闸门是**在启动时一次性解析配置**的，阻断屏上既没有「填写服务器地址」的输入，也没有能改变该判定的操作（「重试」只是重读缓存状态），所以用户不手工改 JSON 就**永远出不去**这一屏。（破窗本地管理员能进，但那是应急通道，不是正常首次使用路径。）

### 3.2 证据链（按数据流顺序）

**证据 A — 安装包默认配置里账号服务器地址为空（源头）**

`desktop/main/config.js:18-34`（`defaultConfig`）：

```js
// `accountServerUrl` is the AUTHORITATIVE source for the account server
// (P0-1). The main process never parses userData/.env, so a URL written
// there would never be read.
auth: { accountServerUrl: '', offlineGraceDays: 7 },
```

`desktop/main/config.js:47-68`：`initUserData()` 首次启动把 `defaultConfig()` 落盘为 `desktop-config.json`（第 68 行 `saveConfig`）——所以每一个全新安装都会得到一个 `auth.accountServerUrl === ""` 的配置文件。

**证据 B — 首次启动 `.env` 模板同样为空（连「可选覆盖」也没带值）**

`desktop/scripts/env.template.desktop:98-105`：

```
# 以下两项是【可选覆盖】,仅在主进程显式注入本文件时生效;
# 留空表示不覆盖 —— 以 desktop-config.json 为准(打包版会并入本文件)。
# 临时把桌面端指向另一台账号服务器(灰度 / 自建),留空表示不覆盖:
ACCOUNT_SERVER_URL=
ACCOUNT_OFFLINE_GRACE_DAYS=
```

并且 `desktop/scripts/env.template.desktop:110` 是 `ECLIPTRIX_AUTH_GATE=on`——**闸门被模板显式打开**。`desktop/scripts/smoke-test.js:1508` 打包冒烟是显式 `ECLIPTRIX_AUTH_GATE: 'off'` 拉起的，所以冒烟门禁**测不到**这个首启阻断屏（这解释了为什么它一路绿灯发到了 1.0.1）。

**证据 C — 解析层没有任何非空兜底**

`desktop/main/authConfig.js:16`：

```js
const DEFAULT_SERVER_URL = ''
```

`desktop/main/authConfig.js:150-158`（`resolveServerUrl`）与 `:188`：

```js
const configured = normaliseServerUrl(String(auth.accountServerUrl || '').trim(), isDev)
const overrideRaw = String((env && env.ACCOUNT_SERVER_URL) || '').trim()
const overridden = overrideRaw ? normaliseServerUrl(overrideRaw, isDev) : ''
if (overridden === null) return configured || DEFAULT_SERVER_URL
if (overridden) return overridden
return configured || DEFAULT_SERVER_URL
...
const serverUrl = resolveServerUrl({ auth, env: environment, isDev })
```

`config` 为空、`env.ACCOUNT_SERVER_URL` 为空 → `serverUrl === ''`。`index.js:279-281` 只落一条 warn 日志：

```js
if (!authConfig.serverUrl) {
  state.logger.warn('auth', 'auth.accountServerUrl is empty — the gate will report server-not-configured (break-glass login still works)')
}
```

紧接着 `index.js:287` 仍 `state.authController.start()`。

**证据 D — 判定表第 2 行把「空 URL」定为阻断**

`desktop/main/authPolicy.js:126-137`（`decideStartup`）：

```js
if (config && config.gateEnabled === false) {
  return { state: 'authenticated', source: 'gate-disabled', reason: null }
}
if (!config || !config.serverUrl) {
  // Keeping the session file here matters: filling in the URL later must not
  // need a fresh login. The UI only offers the break-glass entry (§2.13).
  return { state: 'blocked', source: null, reason: 'server-not-configured' }
}
```

`desktop/main/authController.js:702-728`（`start()`）：`applyDecision(decideStartup({...config...}))`，并写日志
`startup decision state=blocked source=null reason=server-not-configured`（`:723-724`）。

设计文档 `docs/plans/desktop-account-login-gate/spec.md:987` 明确写了默认值：

```
| **`auth.accountServerUrl`** | `userData/desktop-config.json`（**权威**） | 账号服务器基址 | `''`（未配置 → 阻断屏 + 破窗入口） |
```

以及 `:270`：「`serverUrl === ''` 时的行为：闸门不阻断整个应用，而是 `blocked / server-not-configured`，渲染一张只保留『使用本地管理员登录』的提示屏」。——**也就是说这不是某个函数写错，而是方案本身把「全新安装」的默认值设计成了阻断态**，把配置留给了运维/用户手工完成。

**证据 E — 文案如何变成用户看到的那句报错**

- `src/contexts/SessionContext.tsx:191-194`：`bridgeStatus()` 拿到主进程的状态并 `setStatus`；
- `src/components/auth/SessionGate.tsx:158-163`：`status.state === 'blocked'` → 渲染 `<AuthBlocker />`；
- `src/components/auth/AuthBlocker.tsx:91-96`：
  ```tsx
  const title =
    reason === 'maintenance' ? t.auth.maintenance.title
    : reason === 'client-outdated' ? t.auth.outdated.title
    : t.auth.error[authReasonCopyKey(reason) ?? 'unknown'];
  ```
  `authReasonCopyKey('server-not-configured')` → `'serverNotConfigured'`（`src/lib/api/authBridge.ts:567`）；
- `src/lib/i18n.ts:8852`：`serverNotConfigured: 'This installation has no account server configured.'`
- `src/lib/i18n.ts:13592`：`serverNotConfigured: '本次安装尚未配置账号服务器。'`

**证据 F — 阻断屏的「重试」对 `server-not-configured` 是死路，且没有设置服务器地址的入口**

- `AuthBlocker.tsx:120-123` 永远渲染唯一主按钮「重试」`onClick={retry}`；
- `AuthBlocker.tsx:155-159` 对 `server-not-configured` 只追加 `<LocalAdminForm />`（破窗本地管理员表单），**没有任何输入账号服务器地址的 UI**；
- `SessionContext.tsx:208-211`：
  ```tsx
  const retry = useCallback(() => {
    setStatus(BOOTING_STATUS);
    setReloadToken((token) => token + 1);
  }, []);
  ```
  它只是重新调用 `auth:status`；而 `desktop/main/authBridge.js:129` 的 `STATUS` 处理器是 `async () => controller.status()`——**再读一次已算好的状态**；
- `controller.start()` 只在 `index.js:169` 启动时跑过一次（`index.js:246` `readAuthConfig` 的结果固化在 `authConfig` 里），之后没有任何「重新读 `desktop-config.json` 并重新 `decideStartup`」的通道。→ 点「重试」**永远还是同一屏**。

**证据 G — 两层配置语义互相矛盾，导致连「可选覆盖」也容易被忽略**

- `docs/plans/desktop-account-login-gate/spec.md:990` 与 `desktop/scripts/env.template.desktop:100-101` 都说 `ACCOUNT_SERVER_URL` 是「可选覆盖」、模板留空；
- 但 `webserver/docs/deployment-checklist.md:104` 仍写着老的验收项：
  `- [ ] ACCOUNT_SERVER_URL in env.template.desktop matches PUBLIC_BASE_URL.`
  ——部署文档默认「模板里会写上服务器地址」，实现却按新方案留空；两边没对齐，安装包最终就是空值。

**证据 H — 安全校验还会把「填了 plain http 的自建服务器」悄悄打回空值**

`desktop/main/authConfig.js:56-68`（`normaliseServerUrl`）：打包版（`isDev === false`）只接受 `https://`，或回环主机上的 `http://`；`http://<内网或公网IP>` 一律 `return null`，`authConfig.js:190-195` 只 warn 一句「rejected — treated as unconfigured」。也就是说**即便有心的自建部署者把内网 `http://192.168.x.x:8787` 填进 `desktop-config.json`，也会静默回到同一张阻断屏**。（自带局域网测试机时很常见。）

**证据 I — 产品文档仍宣称「无账号、无登录」，与闸门现状脱节**

`README.md:47`：`There is no account, no login, no subscription and no server to deploy — the app opens straight into the editing workspace.`
`README.md:63`：`| **Accounts** | None. Single local owner, no login, no RBAC |`
而 `CLAUDE.md:7-9` 与 `desktop/README.md:237-268` 描述的是已经落地、默认开启的身份闸门。对用户而言，安装版第一屏报错的「意外感」正是这两份说法打架的直接结果。

### 3.3 次要问题（同屏发现，供修复时一并考虑）

1. **阻断屏的文案层级不合适**：`server-not-configured` 直接复用了 `auth.error.serverNotConfigured` 的「错误」口吻文案作为页面标题（`AuthBlocker.tsx:96`），没有解释「这是首次配置缺失」、下一步该做什么、去哪里找地址——与「Anthropic 顶级产品、人机交互最佳实践」的要求不符。
2. **`retry` 死循环感**：按下「重试」瞬间回到 boot 骨架又回到同一屏，用户无法判断是「正在检测」还是「根本不会变」。
3. **破窗入口默认口令 `adminjr` 与自检**：`config.js:25` 默认 `admin/adminjr`，`LocalAdminForm` 会红字提示弱口令（`i18n.ts:8881`），但安装版仍带着公开默认口令发布了（`webserver/docs/deployment-checklist.md:107-115` 的「发布前轮换」显然未执行）。不是本 bug 根因，但属于同一条首启链路的风险点。

### 3.4 评审补充证据（Subtask #1 复核新增）

> 以下为评审对照当前工作树重新取证的结果。它们不推翻 3.1 的根因，但**其中一条直接推翻了 §6 推荐方案的前置假设**，后续 Subtask #2 必须以本节为准。

**证据 J — 推荐方案 A 的默认域名 `id.ecliptrix.app` 在公网 DNS 中根本不存在（NXDOMAIN）**

原稿只测了本机 `dns.lookup`（返回 `198.18.0.39`，那是本机代理的 fake-IP）并在结论里写「无法确认生产服务器在线」。评审用两个**公共 DNS-over-HTTPS 解析器**复核权威解析结果，本机实测输出（2026-12-21）：

```
Cloudflare DoH  https://cloudflare-dns.com/dns-query?name=id.ecliptrix.app&type=A
  → {"Status":3,...}               # 3 = NXDOMAIN，Authority 为 app. TLD NS
AliDNS          https://dns.alidns.com/resolve?name=id.ecliptrix.app&type=A
  → {"Status":3,...}
Cloudflare DoH 对照：
  ecliptrix.app     → Status 3（NXDOMAIN）
  www.ecliptrix.app → Status 3（NXDOMAIN）
  id.ecliptrix.app  → Status 3（NXDOMAIN）
  skillrouter.net   → Status 0，answers 1   （同一通道可用，证明不是网络故障）
  example.com       → Status 0，answers 2
```

即整个 `ecliptrix.app` 域没有任何 A 记录——**不是「TLS 握手失败 / 可能在线」，而是域名未解析**。如果按方案 A/D 把 `https://id.ecliptrix.app` 写进默认配置，全新安装的状态会从
`blocked / server-not-configured` 变成 `unauthenticated / no-session`（`authPolicy.js:138-140` 第 3 行）→ `SessionGate.tsx:145-156` 渲染 `LoginScreen`；`start()` 里 `loadServerMeta()` 失败返回 `null`（`authController.js:679-693`），`LoginScreen.tsx:160-166` 转而渲染 `ServerLoginForm`；用户无论输入什么都会在 `authHttp.js:93-100` 收到 `network_unreachable`。**这只是把一屏报错换成一屏不可用的登录页，不是修复。**

**证据 K — 仓库内没有任何「已上线的公网账号服务器」配置证据**

- `webserver/.env`：`NODE_ENV=development`、`HOST=127.0.0.1`、`PORT=8787`、`DATABASE_PATH=./data/dev.db`、`PUBLIC_BASE_URL=http://127.0.0.1:8787`（本机开发配置）；`webserver/.env.example:23` 同样是 `PUBLIC_BASE_URL=http://127.0.0.1:8787`。
- 根 `.env` 的 21 个键里没有 `ACCOUNT_SERVER_URL` / `NEXT_PUBLIC_ACCOUNT_SERVER_URL`；`desktop/scripts/env.template.desktop` 与打包产物内 `desktop/build/env.template.desktop:109` 的 `ACCOUNT_SERVER_URL=` 均为空。
- `id.ecliptrix.app` 在全仓库只出现于：`webserver/deploy/nginx.conf.example:15,31,33-34`（示例配置）、`desktop/main/authBridge.js:54`（open-external 白名单）、测试夹具与规格/诊断文档。没有一处部署产物证明它已上线；结合证据 J，它连解析都没有。
- 结论：该仓库的默认发行形态里「账号服务器未配置」是**常态**，不是遗漏；方案 A 需要一个真实存在的官方服务器，当前不存在。

**证据 L — 打包内模板比源码模板多 8 行（`prepare-env` 的 banner），行号需换算**

- 源码模板 `desktop/scripts/env.template.desktop`：`:101` `ACCOUNT_SERVER_URL=`，`:110` `ECLIPTRIX_AUTH_GATE=on`。
- `prepare-env.js:253` 的 `banner()` 在文件头加了 **8** 行 `#` 注释（`101→109`、`110→118` 差值均为 +8）；实测 `desktop/release/win-unpacked/resources/app.asar` 内 `scripts/env.template.desktop`：`:109` `ACCOUNT_SERVER_URL=`，`:118` `ECLIPTRIX_AUTH_GATE=on`。
- `renderTemplate()`（`prepare-env.js:224-243`）只替换模板里已存在的键；`ECLIPTRIX_AUTH_GATE=on` 与留空的 `ACCOUNT_SERVER_URL=` 都会原样带入安装包（原稿 2.2 的 asar 取证结论不变，只是行号应对应 109/118）。
- 另：`desktop/build/env.template.desktop` 实测 `:109`/`:118` 与 asar 一致，排除「构建产物与源码不同」的替代解释。

**证据 M — 升级用户的「半截 `auth` 对象」同样落入阻断（浅合并边界）**

`config.js:62` 是浅合并 `{...defaults, ...parsed}`。本机实测：预先写入 `desktop-config.json` = `{"schemaVersion":1,"auth":{"offlineGraceDays":3}}`，再调用 `initUserData()`，结果 `config.auth` 仍为 `{"offlineGraceDays":3}`（没有 `accountServerUrl` 键）→ `readAuthConfig` 得到 `serverUrl=''` → `decideStartup` 返回 `blocked / server-not-configured`。
因此**任何只改 `defaultConfig()` 默认值（原稿 §6 第 1 点的 `config.js:29`）的方案都修不了「auth 对象存在但缺键」的老用户**；修复必须落在 `resolveServerUrl` / `decideStartup` 的判定层，或在 `initUserData()` 里对 `auth` 逐字段补齐（`config.js:41-43` 的注释与 `authConfig.js:118-122` 已声明浅合并由字段级兜底处理）。

**证据 N — 全新安装路径上 `readAuthConfig` 的告警条件为假，一条 warn 都不会记**

`authConfig.js:190` 的条件是 `if (auth.accountServerUrl && serverUrl === DEFAULT_SERVER_URL && logger)`；全新安装 `auth.accountServerUrl === ''` → 条件为假，`readAuthConfig` 不写日志。日志里唯一能看到的提示是 `index.js:279-281` 的那条 `state.logger.warn('auth', ...)`。
另核对：`auth-smoke.js:541-556` 的第 13 条用的是 `config: { auth: { accountServerUrl: '' } }`（显式空串，存在该键），与全新安装的「`defaultConfig` 写入 `''`」结果相同，但输入形状不同——修复后两条路径都要照顾到（原稿 3.2 证据 F 的引用行号经复核全部准确）。

**证据 O — 文档承诺的紧急阀 `ECLIPTRIX_AUTH_GATE=off` 在全新安装上不生效（`userEnv` 覆盖了 `process.env`）**

- `desktop/main/index.js:302-305` 的 `gateEnv()`：`return { ...process.env, ...(state.userEnv || {}) }` —— **`userData/.env` 放在后面，覆盖了继承的 `process.env`**。
- `desktop/scripts/env.template.desktop:110` 固定写入 `ECLIPTRIX_AUTH_GATE=on`，首次启动 `initUserData()` 把它复制为 `userData/.env`，`index.js:157` 的 `loadUserEnv()` 把它读进 `state.userEnv`。
- 本机实测（2026-12-21）：把 `process.env.ECLIPTRIX_AUTH_GATE` 设为 `'off'` 后按 `gateEnv()` 的合并顺序计算，结果值是 `"on"`，`readAuthConfig` 得到 `gateEnabled=true`、`gateDisabledByEnv=false`。
- 影响：`desktop/README.md:274` 写的「启动前设 `ECLIPTRIX_AUTH_GATE=off`」对所有带着随包 `.env` 的全新安装**无效**；`AC-19` 依赖的紧急阀在默认安装上不成立。打包冒烟测不到这一点，是因为 `smoke-test.js:1484` 预先写了一个**空**的 `.env`。
- 这条不是本 bug 的根因，但任何修复方案若以「运维可设 `off` 兜底」为前提，必须先修正它（见评审结论）。

**证据 P — 评审另核查了「方案 B 是否会级联到错误路径」（供候选方案边界审计，非现行缺陷）**

`desktop/main/authController.js:702-729` 的 `start()` 在 `decideStartup` 得出 `authenticated` 后，第 727 行会调用 `schedule()`；而 `schedule()`（`:580-587`）只检查 `state.state === 'authenticated' && !state.localRoot && state.session`。若只把判定表第 2 行改成放行而没有同时处理 `serverUrl === ''` 下的网络路径，则一个**带着旧 `auth-session.json` 又把 URL 清空**的用户会进入 `authenticated`，随后定时器按 `nextTimerDelay()` 反复对空 `baseUrl` 发心跳（`authHttp.js:86` 对空 baseUrl 的 `fetch('/api/v1/...')` 在 Node 主进程里抛错 → `network_unreachable` → `FAILURE_RETRY_MS` 每 60s 重试），形成静默的无效网络轮询。同样 `probeHeartbeat()` 在 `:710` 就可能在 `start()` 当场触发一次。该边界必须在实现方案 B 时一并封住（代码级修法见文末 `## 评审结论` §3.1 第 3 步）。

**补充核对（原稿引用行号复核结果：全部准确，除上文 L 的 asar 行号换算外）**

- `config.js:18-34` / `:47-68` ✓；`authConfig.js:16` / `:56-68` / `:150-158` / `:188` / `:190-195` ✓；`authPolicy.js:126-137` ✓；`authController.js:702-728` ✓（`start()` 行 702，`applyDecision` 711-716，日志 722-725）；`index.js:134-138` / `:157-169` / `:242-251` / `:279-281` / `:302-305` ✓；`authBridge.js:54` / `:129` ✓；`SessionGate.tsx:158-163` ✓；`AuthBlocker.tsx:91-96` / `:120-123` / `:155-159` ✓；`SessionContext.tsx:191-194` / `:208-211` ✓；`authBridge.ts:512` / `:567` ✓；`i18n.ts:8852` / `:13592` ✓；`smoke-test.js:1501-1508` ✓；`authConfig.test.js:41-52` ✓；`authPolicy.test.js:82-91` ✓；`auth-smoke.js:552-555` ✓；`webserver/docs/deployment-checklist.md:104` ✓；`spec.md:987,990,1426` ✓；`README.md:47,63` ✓。

---

## 4. 影响面（Impact Surface）

| 维度 | 影响 |
|---|---|
| **受影响用户** | 所有 Windows 全新安装 Ecliptrix 1.0.1 的用户（首次启动 `%APPDATA%\Ecliptrix\` 不存在 → 必现）；所有把 `desktop-config.json` 里 `auth.accountServerUrl` 留空或删除的老安装用户（升级后同样阻断）；所有自建账号服务器但填了非 https / 非回环 http 地址的用户（被 `normaliseServerUrl` 打回阻断） |
| **受影响功能** | 应用**整体不可用**：`SessionGate` 在 `blocked` 状态只渲染 `AuthBlocker`，工作台（编辑器/任务栏/任何业务功能）完全不挂载（`SessionGate.tsx:158-163`） |
| **仍可走的路径** | 阻断屏底部的「使用本地管理员登录」（`AuthBlocker.tsx:155-158` → `LocalAdminForm`）可用 `admin/adminjr` 进入 `local-root` 会话（`authController.js:771-808`）——但这是应急通道，且界面是被报错屏包着的，普通用户不会认为这是「正常使用」 |
| **不受影响的功能** | 后端本地 FastAPI 与 Next 服务本身正常启动（`index.js:212` `startServices` 早于/独立于闸门判定）；只是渲染层被闸门盖住 |
| **自动化门禁为何没拦住** | 打包冒烟 `desktop/scripts/smoke-test.js:1508` 显式 `ECLIPTRIX_AUTH_GATE: 'off'` 拉起，跳过了 `server-not-configured` 分支；`auth-smoke.js:552-555` 又把该分支断言为**正确**。整条发布门禁里没有任何一项「全新 userData 默认配置首启必须可用」的断言 |
| **受影响的对话/文档** | `docs/plans/desktop-account-login-gate/spec.md:987/990/1426` 的默认值设计；`webserver/docs/deployment-checklist.md:104` 的陈旧条款；`README.md:47/63` 与现状矛盾 |

---

## 5. 候选修复方案对比（Candidate Fixes）

> 每个方案都给出「侵入性 / 风险 / 工作量」三项权衡。修复实现交由 Subtask #2，本节点不落代码。

| # | 方案 | 具体做法 | 侵入性 | 风险 | 工作量 | 评价 |
|---|---|---|---|---|---|---|
| **A** | **安装包内置默认账号服务器地址**（开箱即可用） | 给 `desktop/main/config.js:29` 的默认 `auth.accountServerUrl` 一个**构建期可注入的默认值**（例如 `ECLIPTRIX_DEFAULT_ACCOUNT_SERVER_URL`，缺省 `https://id.ecliptrix.app`），并在 `initUserData()` 里对**空值**做一次性补全；同时 `authConfig.js:16` `DEFAULT_SERVER_URL` 同源取该默认值；`env.template.desktop:101` 保持空（覆盖仍可指向自建）。注意保留「用户显式清空视为未配置」的语义需要区分「缺键/空」与「显式禁用」 | 中（改 `config.js` 默认值 + `authConfig.js` 兜底 + 一次迁移逻辑；单测预期要改：`authConfig.test.js:41-52` 的 `defaults: no server url`、`auth-smoke.js:552` 的预期） | 中：① 默认域名 `id.ecliptrix.app` 必须在公网可达且 TLS 正常（本机 DNS 被测试网络劫持到 `198.18.0.39`，`curl` TLS 握手失败，**无法在本机确认生产服务器在线**——这必须在修复前验证）；② 若服务器宕机，新用户会从 `no account server` 变成「网络错误/离线宽限」屏，体验仍不算「开箱即用」；③ 开源/自建用户会被指向厂商域名（与 `account-platform-finalization` P1-8 的顾虑同源） | 中（约 2 个文件 + 3 处测试调整） | 最贴合「安装版安装之后不发生报错」的字面诉求；但**依赖外部服务器可用性**，若生产账号服务未部署，只是把这一屏换成另一屏 |
| **B** | **默认定性为「本地单机模式」**：空 URL 不再阻断 | 把 `authPolicy.js:133-136` 第 2 行改成「`serverUrl === ''` → 直接放行进工作台（`authenticated / gate-disabled` 或新的 `local-only` 来源）」，或让 `resolveGate()` 在打包版也默认 `false`、只在配置了账号服务器时才开启闸门；把 `server-not-configured` 保留给「登录屏尝试走账号登录但未配置」的交互 | 中（改判定表一行 + `authConfig.js` 的 gate 默认 + 相应测试/规格的语义变更） | 中高：**改变了安全模型**——`desktop-account-login-gate` 规格把「打包版 fail-closed」当 P0 写进多条 AC 与不变式（`CLAUDE.md:263-317`），改成 fail-open 与现行契约/审计冲突；对「需要账号强制登录」的运营方是倒退 | 小（改 1–2 个函数 + 大量文档/测试追认） | 对「单机开源桌面应用」这个产品定位其实最一致（README 也这么写），但**与已评审通过的闸门规格正面冲突**，需要需求方明确拍板 |
| **C** | **把阻断屏做成可自解的首次配置流程**（UI + IPC 新增） | ① `AuthBlocker` 对 `server-not-configured` 不再是「报错标题 + 死重试」，而是标题「尚未配置账号服务器」+ 说明 + **一个可填 URL 的输入表单**（或「使用本地模式继续」按钮）；② 新增 `auth:set-server-url` IPC（`authBridge.js` + 主进程 `config.saveConfig()` 持久化到 `desktop-config.json`）并让 `controller` **重新 `readAuthConfig` + 重新 `decideStartup`**（修掉「重试」死路）；③ 对自建 `http://` 局域网地址给出明确提示而非静默清空 | 高（前端新表单 + 新 IPC + controller 重载配置 + bridge 接口类型 `authBridge.ts` 扩展 + 测试） | 低–中：纯增量，不改变 fail-closed 语义，但**用户仍需自己知道一个服务器地址**；首次安装仍是先看到「未配置」提示（虽不再是报错口吻） | 大（跨进程 + UI + 测试） | 解决「体验差/无路可走」最彻底，但不解决「开箱为什么要用户配服务器」的根因问题；宜与 A 或 B 组合 |
| **D** | **A+B 的保守组合（推荐）**：默认带上官方账号服务器 + 失败时优雅降级 + 可改 | 见第 6 节 | 中 | 中低 | 中 | 见下 |

---

## 6. 推荐方案（Recommended Fix）

> ⚠️ **【评审更新：本节已被 §8《评审结论》取代】**
> 评审复核发现方案 A/D 依赖的 `id.ecliptrix.app` 在公网 DNS 中为 NXDOMAIN（见 §3.4 证据 J/K），且原表第 D 行写「A+B」而本节正文写「A+C」自相矛盾。**最终推荐方案以文末 `## 评审结论`（§8）为准**；本节保留为诊断阶段原稿记录。

> **推荐：方案 D —— 「默认内置账号服务器（A）+ 首启可完成的自愈路径（C 的轻量版）+ 文档同步」。**
> 也就是：**打包版默认就带一个可用的账号服务器地址，让全新安装的开箱状态不再落进 `server-not-configured`；同时保留显式清空/自建覆盖的能力，并让阻断屏（万一仍被触发）不再是一条死路。**

### 6.1 推荐的具体改动点（供 Subtask #2 实现）

1. **默认值不再为空**（根因修复）：
   - `desktop/main/config.js:29`：`auth.accountServerUrl` 的默认值改为构建期常量（`process.env.ECLIPTRIX_DEFAULT_ACCOUNT_SERVER_URL || 'https://id.ecliptrix.app'`）；
   - `desktop/main/authConfig.js:16`：`DEFAULT_SERVER_URL` 同源取该默认值，作为 `resolveServerUrl` 的最后兜底；
   - 迁移：`initUserData()` 读入已有 `desktop-config.json` 时，若 `auth.accountServerUrl` 为**缺键或空串**且用户没有显式禁用标记，则补默认并 `saveConfig`（**只补空，不覆盖用户的手工值**）。
   - `desktop/scripts/env.template.desktop:101` 保持 `ACCOUNT_SERVER_URL=` 留空（留作自建覆盖），不写死——`prepare-env.js` 也无需改。
2. **保留显式关闭语义**（防止「用户想彻底清空」被默默补回）：引入一个明确字段或哨兵值（例如 `auth.accountServerUrl: "none"` 或 `auth.localOnly: true`），在 `resolveServerUrl` 里识别为「用户明确不要账号服务器」→ 走「本地模式」而非阻断；或在文档中说明清空会被补回默认地址。
3. **`server-not-configured` 不再是死路**（体验修复，C 的最小集）：
   - `AuthBlocker.tsx:91-96` 对 `server-not-configured` 使用专门的标题/正文（不再复用 `auth.error.serverNotConfigured` 报错句），并给出「该安装未找到账号服务器配置」的可执行下一步；
   - `retry`（`SessionContext.tsx:208-211`）需要能触发主进程**重新读配置并重判**（新增一个 `auth:reload-config`/`auth:set-server-url` 通道，或在 `STATUS` 时检测配置文件 mtime 变化后重新 `readAuthConfig` + `decideStartup`）；仅重读缓存状态的现状必须改掉；
   - 对 `http://` 非回环地址被拒（`authConfig.js:56-68`）在界面上给出明确原因，不要只写日志后悄悄变回「未配置」。
4. **测试与门禁补位**：
   - 改掉把「默认空 URL → 阻断」钉成预期的测试：`desktop/main/authConfig.test.js:41-52`、`desktop/main/authPolicy.test.js:82-91`、`desktop/scripts/auth-smoke.js:552-555`，改为断言「默认配置 → 指向官方地址」或「默认配置不落 blocked」；
   - 新增一条**全新 userData 首启断言**：`initUserData()` 产物经 `readAuthConfig` 后 `serverUrl !== ''` 且 `decideStartup` 不为 `server-not-configured`（或，对方案 B 的变体，断言 `state === 'authenticated'`）；
   - `desktop/scripts/smoke-test.js:1508` 的 `ECLIPTRIX_AUTH_GATE: 'off'` 保留没问题，但应新增一条「不带 off 的默认首启不能停在 `AuthBlocker`」的冒烟断言（或至少在 `build.ps1`/`build.js` 里加一条静态断言：asar 内 `main/config.js` 的默认 `accountServerUrl` 非空）。
5. **文档对齐**：
   - `webserver/docs/deployment-checklist.md:104` 改成「模板保持留空，默认地址来自桌面端内置常量，自建部署用 `ACCOUNT_SERVER_URL` 覆盖或 `desktop-config.json`」；
   - `README.md:47/63`、`README.zh-CN.md` 的「没有账号/没有登录」与现行闸门不符，需同步修正；
   - `docs/plans/desktop-account-login-gate/spec.md:987/990/1426` 的默认值段落更新（改设计而不是只改代码）。
6. **发布前必须完成的验证（阻断项）**：
   - 在真实网络下确认 `https://id.ecliptrix.app/api/v1/meta` 可达且证书有效（本机探测 DNS 被测试网络劫持到 `198.18.0.39`，`curl` 报 `TLS handshake failed`；**不能据此断定生产服务器挂了，但也不能假设它在线**）；若该服务尚未部署，则**不应**选 A 的「内置默认地址」，应选方案 B（本地模式默认放行）并配一条运营开关；
   - 按 `webserver/docs/deployment-checklist.md:107-115` 把 `localAdmin` 默认口令 `adminjr` 轮换掉（与本次同属首启链路风险）。

### 6.2 推荐理由（为什么不是 A 单一、不是 B 单一）

- **只做 A**（内置默认地址）能把报错字面消除，但把「开箱可用」押在一个外部服务器上：只要运营商/服务器侧一抖，新用户看到的就是另一屏（网络错误/离线宽限/版本闸门），「稳健可靠顶级」的目标没有真正达到；而且与「开源本地优先、README 说没有账号」的产品叙事仍然打架。
- **只做 B**（默认放行）最贴合单机开源定位，但**直接推翻已评审落地的 `desktop-account-login-gate` 安全契约**（打包版 fail-closed、`AuthReason` 联合、多条 AC/不变式、`CLAUDE.md:263-317`），属于需求方需要显式拍板的重大语义变更，不适合由一次 bug 修复悄悄改掉。
- **A+C+D** 的组合：默认有可用地址（不报错）→ 服务器不可达时按既有的 `network`/离线宽限路径降级而不是阻塞在「没配置」→ 用户/运维仍可改地址或显式走本地模式 → 即使再出现「未配置」也是一个能自解的表单而非报错屏。改动集中在配置默认值 + 判定表兜底 + 一个可操作的阻断屏，全部可单测、可回归，风险与工作量都在中档且**每一层都能单独验证**。

### 6.3 不属于本修复范围（明确边界）

- 不改 `authConfig.js:56-68` 的 https 安全策略本身（那是安全需求），只在 UI 层给出被拒原因；
- 不改令牌模型、会话存储、心跳/续期协议；
- 不重构 `webserver/` 账号服务（仅需确认其 `id.ecliptrix.app` 部署是否在线，作为方案 A 的前置条件）。

---

## 7. 附：相关文件索引（后续修复时按此定位）

| 文件 | 关键行 | 角色 |
|---|---|---|
| `desktop/main/config.js` | `:25`, `:29`, `:47-68` | 默认配置 `accountServerUrl: ''`；`initUserData()` 落盘 |
| `desktop/scripts/env.template.desktop` | `:101`, `:110` | 首启 `.env`：`ACCOUNT_SERVER_URL=` 空，`ECLIPTRIX_AUTH_GATE=on` |
| `desktop/main/authConfig.js` | `:16`, `:56-68`, `:150-158`, `:188`, `:190-195` | `DEFAULT_SERVER_URL=''`；URL 合法性（打包版拒绝非回环 http）；解析优先级 |
| `desktop/main/authPolicy.js` | `:126-137` | `decideStartup` 第 2 行 → `blocked / server-not-configured` |
| `desktop/main/authController.js` | `:702-728`, `:739-744`, `:840-844`, `:896-900` | `start()` 一次性判定；`login/register/reset` 对空 URL 抛 `server_not_configured` |
| `desktop/main/index.js` | `:134-138`, `:157-169`, `:242-251`, `:279-281`, `:302-305` | 启动顺序；空 URL 只 warn；`gateEnv()` 注入 `.env` 快照 |
| `desktop/main/authBridge.js` | `:54`, `:129` | `auth:status` 只返回缓存状态（无重读配置）；外部域名白名单含 `id.ecliptrix.app` |
| `src/components/auth/SessionGate.tsx` | `:158-163` | `blocked` → 只渲染 `AuthBlocker` |
| `src/components/auth/AuthBlocker.tsx` | `:91-96`, `:120-123`, `:155-159` | 错误标题映射；唯一「重试」按钮；破窗入口 |
| `src/contexts/SessionContext.tsx` | `:191-194`, `:208-211` | `retry` 只重读状态 |
| `src/lib/api/authBridge.ts` | `:512`, `:567` | `server_not_configured` / `server-not-configured` → `serverNotConfigured` |
| `src/lib/i18n.ts` | `:8852`, `:13592` | 用户看到的那句中英文文案 |
| `desktop/scripts/smoke-test.js` | `:1501-1508` | 冒烟显式关闸，测不到此分支 |
| `desktop/main/authConfig.test.js` | `:41-52` | 断言默认 `serverUrl === ''` |
| `desktop/main/authPolicy.test.js` | `:82-91` | 断言空 URL → `server-not-configured` |
| `desktop/scripts/auth-smoke.js` | `:552-555` | 断言「空 URL → blocked」为预期 |
| `webserver/docs/deployment-checklist.md` | `:104`, `:107-115` | 陈旧验收项与未轮换的默认口令 |
| `docs/plans/desktop-account-login-gate/spec.md` | `:987`, `:990`, `:1426` | 默认值 `''` 的设计出处 |
| `README.md` / `README.zh-CN.md` | `README.md:47`, `:63` | 「无账号无登录」的过时描述 |

---

## 评审结论

> 评审节点：Subtask #1「分析报告评审与修复」· 2026-12-21
> 结论：**根因成立、证据链经复核完整；但原稿推荐的方案 A/D 有一个被实证推翻的前提（`id.ecliptrix.app` 在公网 DNS 为 NXDOMAIN），不能按原推荐实施。最终推荐改走「方案 B′：未配置账号服务器 = 本地单机模式」，并给出可验证的最小改动清单。**

### 1. 根因证据审计（对应 Goal 1）

| 审计问题 | 结论 | 依据 |
|---|---|---|
| 引用的代码确实在失败路径上被执行？ | **是**。全新 userData 首启：`index.js:134` `initUserData()` 落盘 `accountServerUrl:''` → `:157` `loadUserEnv()` → `:169` `startIdentityGate()` → `:243` `readAuthConfig()`（`authConfig.js:188` `resolveServerUrl` 返回 `''`）→ `:287` `controller.start()` → `controller.js:711-716` `decideStartup()` 命中 `authPolicy.js:133-136` → `applyDecision(blocked / server-not-configured)` → `buildStatus()` → `authBridge.js:129` `auth:status` → `SessionContext.tsx:191-194` → `SessionGate.tsx:158-163` → `AuthBlocker.tsx:91-96` → `i18n.ts:8852` | 评审在本机重新跑了纯 Node 复现（全新 tmp userData），输出 `serverUrl="" gateEnabled=true` 与 `{"state":"blocked","source":null,"reason":"server-not-configured"}`；并核对 asar 内 `main/config.js:29` 与 `scripts/env.template.desktop:109/118`（证据 A/B/L）。 |
| 证据能解释观察到的症状？ | **能，且是唯一路径**。`serverNotice` 文案只有 `auth.error[authReasonCopyKey(reason)]` 一个来源，`reason==='server-not-configured'` 的映射在 `authBridge.ts:567` 固定指向 `serverNotConfigured`。 | 交叉核对 `authErrors.js:86`、`authBridge.ts:567`、`i18n.ts:8852/13592`。 |
| 是否有反例/替代解释被漏掉？ | 原稿漏了 7 条，已补入 §3.4：**J** 官方域名 NXDOMAIN（推翻 A/D）；**K** 仓库无已上线账号服务器；**L** 打包模板行号 +8 换算；**M** `auth` 半截对象浅合并；**N** 全新安装 `authConfig.js:190` 告警条件为假（零 warn）；**O** `gateEnv()` 让 `.env` 的 `ECLIPTRIX_AUTH_GATE=on` 盖掉 `process.env` 的 `off`，文档承诺的紧急阀在默认安装上无效；**P** 单纯放行会触发空 `baseUrl` 的心跳轮询。 | §3.4 全部为本机实测输出。 |
| 证据本身有一处事实错误？ | 有：原稿在方案 A 风险栏写「本机 DNS 被测试网络劫持到 198.18.0.39，无法确认生产服务器在线」。评审用 Cloudflare DoH 与 AliDNS 两个独立解析器查询：`id.ecliptrix.app` / `ecliptrix.app` / `www.ecliptrix.app` 均为 **Status 3（NXDOMAIN）**，同通道 `skillrouter.net`、`example.com` 正常返回（Status 0）。这不是「可能在线」，是**域名不存在**。 | §3.4 证据 J。 |

### 2. 候选方案审计（对应 Goal 2）

| 方案 | 边界覆盖审计 | 是否最小 / 有没有回归 | 结论 |
|---|---|---|---|
| **A**（内置 `https://id.ecliptrix.app`） | 覆盖不了「服务器不存在」：全新安装会从 `blocked / server-not-configured` 变成 `unauthenticated / no-session`（`authPolicy.js:138-140`）→ `LoginScreen`；`loadServerMeta()` 失败返回 `null`（`authController.js:679-693`）→ `ServerLoginForm`（`LoginScreen.tsx:160-166`）；任何登录都会 `network_unreachable`（`authHttp.js:93-100`）。**把一屏报错换成不可用的登录页。** | 引入对外部基础设施的硬依赖；域名未上线即回归 | **否决**（证据 J、K） |
| **B 原样**（只改 `authPolicy.js:133-136` 放行） | ① 会把「用户填了被拒绝的 http 远程地址」静默当成放行（`authConfig.js:56-68` 返回 `null` → `serverUrl===''`），掩盖配置错误；② 不带 `serverUrl` 的缓存会话会进 `start()` 的 `probeHeartbeat()` + `schedule()`（`authController.js:710,727`，`schedule()` `:580-587` 只判 `authenticated && session`）→ 对空 `baseUrl` 反复 `fetch('/api/v1/...')` → `FAILURE_RETRY_MS` 每 60s 空转（证据 P）；③ 缺 `source` 语义（只有 `gate-disabled` 会被渲染成「闸门被关」红条或「开发模式」琥珀条，都不对） | 改动小，但两个边界未封 | **需加约束后采纳（B′）** |
| **C**（阻断屏改成可填 URL 的自愈表单） | 覆盖不了「开箱不报错」：首启仍是阻断屏 + 要求用户知道一个服务器地址；且要新增 IPC、`authBridge.ts` 类型、preload、controller 重载配置，跨进程面大 | 不是最小改动；单独做不解决根因 | **暂不纳入本轮**（可作后续增强） |
| **D**（原稿：A + C 轻量版 + 文档） | 依赖 A，而 A 已被 J 否决；且原表第 D 行写「A+B」、§6 正文写「A+C」，自相矛盾 | — | **否决** |
| **B′（最终推荐）** | 见下 | 改动集中在判定层 + controller 守卫 + 3 个渲染分支 + 测试；不改变 fail-closed 的其它分支 | **采纳** |

### 3. 最终推荐方案：**B′ —— 「未配置账号服务器 = 本地单机模式（local-mode）」+ 同链路两处必要配套**

**一句话**：把「安装里没有任何账号服务器地址」从**阻断态**改为**一等公民的本地单机模式**（`authenticated / source:'local-mode'`），让全新安装直接进入工作台并显示一条非错误提示；同时**保留**「填了但非法」的阻断（不能把配置错误吞成静默回退），并封死空 URL 的心跳轮询与紧急阀被覆盖两个边界。

#### 3.1 最小改动清单（供 Subtask #2 实施）

1. **`desktop/main/authConfig.js`**：在 `readAuthConfig` 返回值里新增布尔字段 `serverUrlRejected` —— 当**非空的** `auth.accountServerUrl` 或 `env.ACCOUNT_SERVER_URL` 被 `normaliseServerUrl` 判为 `null` 时为 `true`（仅靠 `auth.accountServerUrl && serverUrl === DEFAULT_SERVER_URL` 判断会漏掉「env 被拒」和「config 被拒但有合法 env 覆盖」两种组合）。同时把 `:190` 的 warn 条件扩展到 env 被拒的情况。
2. **`desktop/main/authPolicy.js:133-137`**（判定表第 2 行）：
   - `config.gateEnabled === false` → 仍 `authenticated / gate-disabled`（第 1 行不动）；
   - `!config || !config.serverUrl` → 若 `config.serverUrlRejected === true` 仍返回 `blocked / server-not-configured`（非法配置要明说，不能静默本地化）；否则返回 **`{ state: 'authenticated', source: 'local-mode', reason: null }`**（保留缓存 `session` 文件不删）。
   - 其余第 3–12 行不动。
3. **`desktop/main/authController.js`**：
   - `SOURCE` 常量加 `LOCAL_MODE: 'local-mode'`；
   - `currentUser()`（`:283-310`）：`state.source === 'local-mode'` 时返回一个本地单一所有者 `SessionUser`（建议 `id:'local-owner'`、`role.key:'owner'`、`permissions:['*']`、`displayName` 用新增 i18n 文案或 `config.localAdmin.username`），否则 `AccountMenu` 无用户可显示；
   - `start()`（`:709-710`）：`if (config.serverUrl) state.serverMeta = await loadServerMeta()`，`if (config.serverUrl && session) probeHeartbeat(...)` —— 空 URL 不发任何请求；
   - `schedule()`（`:580-587`）：保持 `authenticated && !localRoot && state.session` 外，再要求 `config.serverUrl`（封住证据 P 的空 baseUrl 轮询）；`onWindowFocused()` 已有 `!state.session` 早退不受影响；
   - `logout()`（`:815-832`）：清会话后不要硬编码 `applyDecision({state:'unauthenticated', reason:null})`，改为重新调用 `decideStartup({session:null, now:now(), config, heartbeat:null})`，这样 `local-mode` / `gate-disabled` 下点退出仍回到放行态而不是掉到没有服务器的登录屏（顺带修既有的同类问题）。
4. **渲染层**（三处分支 + 三处 i18n，缺一不可，否则 `AuthSource` 类型与 i18n 接口校验挂）：
   - `src/lib/api/authBridge.ts:26` `AuthSource` 联合新增 `'local-mode'`；
   - `src/components/auth/SessionGate.tsx:31-44` `useGateNotices()`：`status.source === 'local-mode'` → `{ tone: 'warning', text: t.auth.localMode.badge }`（琥珀条，非红色；红色条只留给 `securityWarning === 'gate-disabled'`）；
   - `src/components/auth/AccountMenu.tsx:124-144` `AccountSourceNote`：`source === 'local-mode'` 时显示本地模式说明；
   - `src/lib/i18n.ts`：`Translations` 接口（约 `:4178` 附近）、`translations.en`（约 `:8923` 附近）、`translations['zh-CN']`（约 `:13663` 附近）**三处同批**新增 `auth.localMode.badge`（例：`'Local mode — no account server configured'` / `'本地模式：未配置账号服务器'`）。文案不得复述 `This installation has no account server configured.` 的报错句，并要说明如何启用账号登录（编辑 `desktop-config.json` 的 `auth.accountServerUrl` 或设置 `ACCOUNT_SERVER_URL`）。若需要说明正文，新增键必须同时有渲染点以满足 `noDeadI18nKeys` 门禁。
5. **`desktop/main/index.js:302-305` `gateEnv()` 优先级修正**：改为 `{ ...(state.userEnv || {}), ...process.env }` —— 继承环境（运维显式设置的 `ECLIPTRIX_AUTH_GATE=off`、`ACCOUNT_SERVER_URL`）优先于随包 `.env` 模板；随包模板在继承环境未设时仍生效。同时把 `index.js:279-281` 的 warn 文案从「the gate will report server-not-configured」改为「未配置 → 本地模式」。
6. **`desktop/scripts/env.template.desktop:107-110` 注释更新**：写明随包默认闸门为 on、改为 off 请用系统环境变量而不是本文件（或去掉 `ECLIPTRIX_AUTH_GATE=on` 赋值——默认值本来就是 on，删掉可彻底消除覆盖源）。**升级用户**已有 `.env` 里的 `ECLIPTRIX_AUTH_GATE=on` 不会自动消失，所以第 5 项的合并顺序修正是必需的，不能只删模板行。
7. **测试更新（改预期，不是删断言）**：
   - `desktop/main/authPolicy.test.js:82-93`：拆成两条 —— ① 空 URL 且非 rejected → `authenticated / local-mode`（并断言不清理会话）；② `serverUrlRejected:true` → 仍 `blocked / server-not-configured`（保留 `clearsSession === false` 断言）；
   - `desktop/main/authConfig.test.js:41-52`：断言默认 `serverUrl === ''` 且 `serverUrlRejected === false`；新增「`http://remote` → `serverUrlRejected === true`」「env 覆盖被拒 → `serverUrlRejected === true` 且合法 config 仍生效」；
   - `desktop/scripts/auth-smoke.js:541-556` 第 13 条：输入是显式 `accountServerUrl:''` → 预期改为 `authenticated / local-mode`（这与「未配置」语义一致），并新增一条「`accountServerUrl:'http://example.com'` → `blocked / server-not-configured`」把非法配置的阻断钉住；
   - 新增**全新 userData 首启断言**：`initUserData()` → `readAuthConfig` → `decideStartup` 结果 `state==='authenticated'` 且 `source==='local-mode'`（不含任何 `blocked`）；
   - 新增 `gateEnv` 合并顺序单测（`process.env.ECLIPTRIX_AUTH_GATE='off'` + `userEnv.ECLIPTRIX_AUTH_GATE='on'` → 结果 `off`；`process.env.ACCOUNT_SERVER_URL` 不被模板空串盖掉）。
8. **文档同步**（与代码同批，避免再次出现「规格写的和跑的不一样」）：
   - `docs/plans/desktop-account-login-gate/spec.md:987/990` 与 §2.13 行「未配置账号服务器 → blocked / server-not-configured」改为「未配置 → local-mode；仅非法 URL 被拒 → blocked / server-not-configured」；`:1426` R-01 的说明随之更新；
   - `desktop/README.md:255,259-262,274-278`：补 `local-mode` 状态与如何从本地模式切换到账号登录（填 `accountServerUrl` 重启）；`webserver/docs/deployment-checklist.md:104` 的陈旧验收项改为「模板留空；自建/官方地址由 `desktop-config.json` 或 `ACCOUNT_SERVER_URL` 提供」；
   - `README.md:47,63` / `README.zh-CN.md:44,58`：「无账号无登录」与闸门并存的现状写清楚（默认本地模式；可选连接账号服务器），二者取一个口径。
9. **不改的边界**：`authConfig.js:56-68` 的 https 安全策略不动；令牌/会话存储/心跳协议不动；`webserver/` 不重构。

#### 3.2 边界用例矩阵（为什么 B′ 覆盖得住而原方案会漏）

| 场景 | 预期结果（B′） | 依据 |
|---|---|---|
| Windows 全新安装首次启动（无 userData） | `authenticated / local-mode`，直进工作台 + 琥珀条「本地模式」 | 步骤 2/4 |
| 老用户 `desktop-config.json` 缺 `auth.accountServerUrl`（证据 M 的半截对象） | 同上（`String(auth.accountServerUrl \|\| '')` → `''` → 非 rejected） | 步骤 1/2 |
| 用户把 URL 清成 `''` 并重启 | 本地模式，缓存会话文件保留 | 步骤 2（不删会话） |
| 带旧会话且 URL 为空 | 本地模式，**不会**发任何心跳请求 | 步骤 3 的 `schedule()` / `start()` 守卫 |
| 自建者填 `http://192.168.1.5:8787` | 仍 `blocked / server-not-configured`，并 warn（不被吞成静默本地模式） | 步骤 1/2、`authConfig.js:190` |
| `ECLIPTRIX_AUTH_GATE=off`（系统环境变量） | `authenticated / gate-disabled`（第 1 行优先） | 步骤 5 |
| `ECLIPTRIX_AUTH_GATE=on` + 无 URL（随包默认组合） | 本地模式 | 步骤 2 |
| dev（`--dev`，无 URL） | `gate-disabled`（不变，琥珀「开发模式」） | 第 1 行不变 |
| 本地模式下点「退出登录」 | 回到本地模式，不掉到 LoginScreen | 步骤 3 的 `logout()` |
| 配置了合法 https 账号服务器 | 行为完全不变（`unauthenticated/no-session` → 登录屏） | 第 3–12 行不动 |
| 配置了账号服务器但服务器挂了 | 行为不变（既有 `network` / 离线宽限 / 登录屏 `ServerLoginForm`） | 无改动 |

#### 3.3 为什么不选其它结论（最终理由）

- **不选 A/D**：`id.ecliptrix.app` 实测 NXDOMAIN（Cloudflare DoH + AliDNS 双源，证据 J），仓库内也没有任何已部署账号服务的证据（证据 K）。默认写一个不存在的域名只会把「未配置」的阻断屏换成「登录不了」的登录屏，用户仍然进不去，**且把「开箱可用」建在外部基础设施上**。
- **不选 C 单独做**：阻断屏表单再优雅，首启还是「先要求用户配服务器」，与用户诉求「安装版安装之后不发生报错」正面冲突；跨 IPC 的改动面也远大于 B′。
- **B′ 是满足诉求的最小改动**：改的是判定表 1 行 + controller 的 4 处守卫 + 渲染 3 个分支 + 3 个测试预期，没有改安全模型里真正要 fail-closed 的部分（`bridge-unavailable`、被拒 URL、维护模式、版本闸门、已配置服务器的断网路径全部保持原样）；全程可单测、可回归，每一层都能单独验证。
- **「本地模式」与产品叙事一致**：`README.md:47` 说「没有账号、没有登录」，`CLAUDE.md` 说桌面包启动即过闸门——B′ 让两者不再打架：默认可离线本地使用，愿意用账号服务的填 URL 即可。

#### 3.4 已知风险与后续项（不阻塞本轮）

1. **`server-not-configured` 文案沿用的仍是报错口吻**（`i18n.ts:8852/13592`）。B′ 后它只在「填了非法 URL」时出现，建议把这条文案改成「账号服务器地址无效（需 https:// 或回环 http://）…」，并在 `AuthBlocker` 给出 `%APPDATA%\Ecliptrix\desktop-config.json` 的可复制路径。属可选体验项，不阻塞根因修复。
2. **「重试」按钮对 `server-not-configured` 仍是死路**（`SessionContext.tsx:208-211` 只重读 `auth:status`；`authBridge.js:129` 返回缓存状态）。B′ 后该状态只在非法 URL 时出现，建议顺手让 `STATUS` 在检测到配置文件 mtime 变化时重跑 `readAuthConfig` + `decideStartup`，或在 blocker 文案里直说「改完重启」。非必需。
3. **`localAdmin` 默认口令 `adminjr` 仍随包发布**（`config.js:25`），`webserver/docs/deployment-checklist.md:107-115` 的轮换要求未落地；与本次同属首启链路，建议单独开单处理，不并入本修复。
4. **本地模式下的 AccountMenu**：`devices` / `changePassword` / `account centre` 这些账号服务器专属入口在 `local-mode` 下调用会得到 `server_not_configured` 或 `forbidden`。建议 `AccountMenu` 对 `source === 'local-mode'` 隐藏这些入口（或禁用并给提示）；最低限度是第 3.1 步 3 的 `logout()` 修正保证不会掉到登录屏。

### 4. 复核后的最终建议（一句话）

> **执行 B′：`authPolicy.js` 把「空且未被拒绝的 serverUrl」判为 `authenticated / local-mode`；`authConfig.js` 增加 `serverUrlRejected` 保留非法 URL 的阻断；`authController.js` 补 `currentUser` / `start` / `schedule` / `logout` 四处守卫；渲染层与 i18n 加 `local-mode` 分支与提示；`gateEnv()` 让继承环境优先于随包 `.env`；并同步更新 3 个测试文件的预期与 4 份文档。**


## 实施过程发现的方案缺陷

> 实施节点（Subtask #2）对照当前工作树实施 B′ 时发现的三处细则，已在本次实现中按修正后的方式处理：

1. **`logout()` 有两处（`localRoot` 分支与普通会话分支），评审清单只点了后者。** `authController.js` 的 `logout()` 在 `state.localRoot` 为真时也会硬编码 `applyDecision({ state: 'unauthenticated', source: null, reason: null })`——在 `local-mode` / `gate-disabled` 下会掉回登录屏/阻断屏。修正：两处都改为重新调用 `decideStartup({ session: null, now: now(), config, heartbeat: null })`。
2. **`onWindowFocused()` 也缺少 `serverUrl` 守卫。** 评审清单只点了 `start()` 与 `schedule()`；但 `onWindowFocused()` 在 `authenticated && session` 时也会直接 `runHeartbeatRound()`，对空 `baseUrl` 发请求。修正：在该函数开头同样加 `if (!config.serverUrl) return buildStatus()`。
3. **`gateEnv()` 抽出为可测试的 `mergeGateEnv()`（`authConfig.js`）**，`index.js` 的 `gateEnv()` 退化为一行委托，以便单测直接覆盖「继承环境优先于随包 `.env`」的合并顺序（原函数在 `index.js` 模块内、依赖 `electron`，无法纯 Node 测试）。行为不变。
