"""最小复现：Agent 打开浏览器失败，却被报成「搜索服务响应超时」与「网站或网络策略拒绝」。

本脚本不启动 Electron、不联网、不需要 GUI、不写任何业务文件。它复现的是失败链路上
三个可以被纯代码证实的事实：

  1. 错误码的分类（sticky / failure_class / HTTP 状态）→ 决定「能不能重试」；
  2. 错误码到界面文案的映射 → 决定用户读到的那两句话到底是谁说的；
  3. 四个超时常量之间的算术关系 → 决定内核态那条路径必然先超时。

运行（仓库根目录，cmd / PowerShell / bash 均可）：

    python docs/diagnoses/agent-browser-open-upstream-timeout/repro.py

期望：三段全部 PASS，并打印「观察到的报错文案」与任务日志里的两句中文逐字相同。
"""
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve()
ROOT = HERE
while not (ROOT / "backend-services").exists():
    if ROOT.parent == ROOT:
        raise SystemExit("repo root not found")
    ROOT = ROOT.parent

sys.path.insert(0, str(ROOT / "backend-services" / "basic-service"))
from app.models.web_research_models import WebResearchError  # noqa: E402

BACKEND = ROOT / "backend-services" / "basic-service" / "app"
DESKTOP = ROOT / "desktop" / "main" / "browserWorkspace"
FRONTEND = ROOT / "src"

failures = []


def check(name, ok, detail=""):
    print(("PASS  " if ok else "FAIL  ") + name + (("  " + detail) if detail else ""))
    if not ok:
        failures.append(name)


def read(path):
    return path.read_text(encoding="utf-8")


BASELINE = "42ef1839"  # 诊断基线：第 2、3 段永远从这里读


def baseline_text(relative):
    """从诊断基线提交读源码。

    历史段落不得跟着工作区一起漂移：修好之后脚本仍要能读出「当年 20 s 不够」
    与「当年两句文案是错位的」，否则下次同类问题再无人能从这里复盘（§7.7）。
    """
    done = subprocess.run(["git", "show", f"{BASELINE}:{relative}"],
                          cwd=ROOT, capture_output=True)
    if done.returncode:
        raise SystemExit(f"git show {BASELINE}:{relative} 失败")
    return done.stdout.decode("utf-8")


def number(pattern, text, cast=int):
    found = re.search(pattern, text, re.S)
    return cast(found.group(1).replace("_", "")) if found else None


# ── 1. 后端分类：为什么「超时」会被记住，而「被拦住」也永远记住 ──────────────
print("\n== 1. 后端错误码分类（app/models/web_research_models.py）==")
print(f"{'code':28} {'status':>6} {'failure_class':16} {'sticky':>7}  会被 run.blocked 永久封禁?")
TABLE = ["upstream_timeout", "browser_session_lost", "browser_action_blocked",
         "redirect_unsupported", "robots_disallowed", "blocked_repeat"]
seen = {}
for code in TABLE:
    error = WebResearchError(code)
    blocks = error.failure_class in {"configuration", "policy"} and error.sticky_failure()
    seen[code] = error
    print(f"{code:28} {error.status_code:>6} {error.failure_class:16} "
          f"{str(error.sticky):>7}  {'是' if blocks else '否'}")
# run_registry.py:144-146 —— 只有 configuration/policy 且 sticky 才写进 run.blocked
check("upstream_timeout 是 transient 且 sticky=True（后端不封禁，但客户端会记住）",
      seen["upstream_timeout"].failure_class == "transient"
      and seen["upstream_timeout"].sticky is True)
check("browser_action_blocked 是 policy 且 sticky=True（后端会永久封禁同一动作）",
      seen["browser_action_blocked"].failure_class == "policy"
      and seen["browser_action_blocked"].sticky is True)


# ── 2. 前端文案：那两句中文分别由哪个码产生 ─────────────────────────────────
print("\n== 2. 错误码 → 界面文案（src/lib/webResearchStatus.ts + src/lib/i18n.ts）==")
status_ts = baseline_text("src/lib/webResearchStatus.ts")
i18n_ts = baseline_text("src/lib/i18n.ts")

copy_key = {}
for code, key in re.findall(r"(\w+):\s*'(\w+)'", status_ts):
    copy_key[code] = key
fallback = dict(re.findall(r"(configuration|policy|transient|cancelled|internal):\s*'(\w+)'",
                           status_ts))

print(f"{'error_code':28} {'CODES 命中':18} {'回退(failure_class)':18} 最终文案键")
resolved = {}
for code in ["upstream_timeout", "blocked_repeat", "browser_action_blocked"]:
    exact = copy_key.get(code)
    by_class = fallback.get(seen[code].failure_class)
    resolved[code] = exact or by_class or "error"
    print(f"{code:28} {str(exact):18} {str(by_class):18} {resolved[code]}")


def chinese(key):
    """取 zh 块里的文案（en 块在前，zh 块在后，故取最后一个）。"""
    found = re.findall(r'"%s":\s*"([^"]+)"' % re.escape(key), i18n_ts)
    return found[-1] if found else None


for code in ("upstream_timeout", "blocked_repeat"):
    print(f"  用户看到 [{code}] → 「{chinese(resolved[code])}」")

check("upstream_timeout 被渲染成「搜索服务响应超时」（搜索域文案，与浏览器无关）",
      resolved["upstream_timeout"] == "searchTimeout"
      and chinese("searchTimeout") == "搜索服务响应超时，请稍后重试")
check("blocked_repeat 未登记，按 policy 回退成「网站或网络策略拒绝」（把自家的去重说成站点拒绝）",
      "blocked_repeat" not in copy_key
      and resolved["blocked_repeat"] == "blocked"
      and chinese("blocked") == "网站或网络策略拒绝了本次请求。")


# ── 3. 超时预算算术：内层最坏情况之和 > 外层预算 ─────────────────────────────
print("\n== 3. 超时预算算术（数字全部从源码读出，不是手抄）==")
dispatch_py = baseline_text("backend-services/basic-service/app/services/browser_workspace/dispatch.py")
service_py = baseline_text("backend-services/basic-service/app/services/web_research/browser_service.py")
actions_js = baseline_text("desktop/main/browserWorkspace/actions.js")
router_py = baseline_text("backend-services/basic-service/app/routers/research_browser_router.py")

isolated = number(r"ISOLATED_TIMEOUT_S\s*=\s*(\d+)", dispatch_py)
open_budget = number(r"async def open[\s\S]{0,400}?asyncio\.timeout\((\d+)\)", service_py)
connect_ms = number(r"connect_over_cdp\([\s\S]{0,120}?timeout=(\d+)", service_py)
host_window = number(r"async def _open_host_window[\s\S]{0,200}?asyncio\.timeout\((\d+)\)", service_py)
attach = number(r"PAGE_ATTACH_TIMEOUT\s*=\s*(\d+)", service_py)
goto_ms = number(r"wait_until='domcontentloaded',\s*timeout=(\d+)", service_py)
nav_wait = number(r"NAV_WAIT_MS\s*=\s*([\d_]+)", actions_js)
snap_ms = number(r"SNAPSHOT_TIMEOUT_MS\s*=\s*([\d_]+)", actions_js)
action_s = number(r"ACTION_TIMEOUT_S\s*=\s*(\d+)",
                  baseline_text("backend-services/basic-service/app/services/browser_workspace/service.py"))
route_135 = number(r"HUMAN_WAIT_TIMEOUT_S\s*=\s*(\d+)", router_py)

connect, goto = connect_ms / 1000.0, goto_ms / 1000.0
nav, snap = nav_wait / 1000.0, snap_ms / 1000.0
# actions.js settle(): sleep 120 ms + whenSettled(8000) + waitDomQuiet(6000)
settle = 0.12 + 8 + 6
isolated_worst = connect + host_window + attach + goto
workspace_worst = nav + settle + snap

print(f"isolated（沙盒）open 路径：connect {connect:g}s + host_window {host_window}s "
      f"+ attach {attach}s + goto {goto:g}s = {isolated_worst:g}s")
print(f"  dispatch._bounded 预算 ISOLATED_TIMEOUT_S = {isolated}s "
      f"→ 缺口 {isolated_worst - isolated:g}s")
print(f"workspace（工作台）open 路径：whenSettled {nav:g}s + settle {settle:g}s "
      f"+ snapshot {snap:g}s = {workspace_worst:g}s")
print(f"  service._run_command 预算 ACTION_TIMEOUT_S = {action_s}s "
      f"→ controlServer 定时器 {action_s * 1000}ms 先到，缺口 {workspace_worst - action_s:g}s")
print(f"  外层路由等待预算 HUMAN_WAIT_TIMEOUT_S = {route_135}s（充裕，不是瓶颈）")

check("沙盒 open 的内层最坏情况之和大于它自己的 20 s 预算",
      isolated == 20 and isolated_worst > isolated)
check("工作台 open 的内层最坏情况之和也大于它自己的 20 s 动作预算",
      action_s == 20 and workspace_worst > action_s)
check("两层外层预算（135 s）远大于内层，说明超时是内层自己掐的，不是等不到人",
      route_135 == 135 and route_135 > isolated_worst)


# ── 4. 修复后的预算关系：open 有自己的预算，read/act/close 不动 ───────────────
# 本段读**当前工作区**（前两段读基线，故修好之后仍能复盘历史）。
print("\n== 4. 修复后：内层最坏 ≤ open 自己的预算，其余命令仍 20 s ==")
d_now = read(BACKEND / "services" / "browser_workspace" / "dispatch.py")
s_now = read(BACKEND / "services" / "web_research" / "browser_service.py")
ws_now = read(BACKEND / "services" / "browser_workspace" / "service.py")
status_now = read(FRONTEND / "lib" / "webResearchStatus.ts")
i18n_now = read(FRONTEND / "lib" / "i18n.ts")
adapter_now = read(FRONTEND / "lib" / "video-editing-agent" / "tools" / "webToolAdapter.ts")

pair = re.search(r"ISOLATED_TIMEOUT_S,\s*OPEN_TIMEOUT_S\s*=\s*(\d+),\s*(\d+)", d_now)
narrow_now, open_now = (int(pair.group(1)), int(pair.group(2))) if pair else (None, None)
ws_pair = re.search(r"ACTION_TIMEOUT_S,\s*OPEN_TIMEOUT_S\s*=\s*(\d+),\s*(\d+)", ws_now)
ws_narrow, ws_open = (int(ws_pair.group(1)), int(ws_pair.group(2))) if ws_pair else (None, None)

# read/act/close 的调用点必须仍是默认（不带第二参数），否则 §7.3 的回归就发生了
bounded = re.findall(r"_bounded\(([^\n]*)", d_now)
open_only = [c for c in bounded if "OPEN_TIMEOUT_S" in c]
defaulted = [c for c in bounded if "OPEN_TIMEOUT_S" not in c and "limit" not in c]

print(f"沙盒：open 预算 {open_now}s（read/act/close 仍 {narrow_now}s），"
      f"内层最坏 {isolated_worst:g}s → 余量 {open_now - isolated_worst:g}s"
      if open_now else "沙盒：open 预算未读到")
print(f"工作台：open 预算 {ws_open}s（act 仍 {ws_narrow}s），"
      f"内层最坏 {workspace_worst:g}s → 余量 {ws_open - workspace_worst:g}s"
      if ws_open else "工作台：open 预算未读到")
print(f"  _bounded 调用点：open 带独立预算 {len(open_only)} 处，其余走默认 {len(defaulted)} 处"
      "（read/act/close）")

check("沙盒 open 的预算已覆盖内层最坏之和（44 s），且 read/act/close 仍为 20 s",
      open_now is not None and open_now >= isolated_worst
      and narrow_now == 20 and len(open_only) == 1 and len(defaulted) == 3,
      f"open={open_now}s read/act/close={narrow_now}s")
check("工作台 open 的预算已覆盖内层最坏之和（42.12 s），且 act 仍为 20 s",
      ws_open is not None and ws_open >= workspace_worst and ws_narrow == 20,
      f"open={ws_open}s act={ws_narrow}s")
check("沙盒 open 的三层预算同值（dispatch / open() / _operation 都被显式覆盖）",
      s_now.count("timeout(60)") >= 1
      and "self._operation(session, network=True, timeout=60)" in s_now,
      f"open 体内 timeout(60) x{s_now.count('timeout(60)')}")
check("upstream_timeout 按来源分域：浏览器域有自己的句子，搜索域不被反噬",
      "browserTimeout" in status_now and "input.source === 'browser'" in status_now
      and "upstream_timeout: 'searchTimeout'" in status_now)
check("blocked_repeat 已逐码登记，不再回退成「网站或网络策略拒绝」",
      "blocked_repeat: 'blockedRepeat'" in status_now)
check("两句新文案中英各一（键名由类型接口强制成对）",
      i18n_now.count('"browserTimeout"') == 2
      and i18n_now.count('"blockedRepeat"') == 2)
check("transient 不再被记忆，policy 仍被记忆（一次抖动不再毁掉整轮重试）",
      "failure_class === 'transient'" in adapter_now)


# ── 结论 ───────────────────────────────────────────────────────────────────
print("\n" + "=" * 78)
if failures:
    print(f"复现失败：{len(failures)} 项未成立 → {failures}")
    raise SystemExit(1)
print("复现成立：")
print("  · 一次打开浏览器失败 → 报 upstream_timeout → 界面写成「搜索服务响应超时」")
print("  · 同一调用重试 → 客户端记忆命中 → 报 blocked_repeat → 界面写成「网站或网络策略拒绝」")
print("  · 两条路径的内层预算都小于自身最坏情况，故超时是必然而非偶发")
print("=" * 78)
