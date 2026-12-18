"""工作台驱动：`WorkspaceDriver` 协议 + 走回环控制服务的真实实现（spec §4.3.1）。

为什么有协议：服务/策略层只依赖这些方法，测试用 `FakeWorkspaceDriver`
（tests/browser_workspace_fakes.py）替换传输，**不 mock 授权/策略层**。
授权真相在主进程：`consent_granted()` 只读 `/v1/health`，后端从不写授权（R1-4）。
"""
import time
from typing import Protocol
from uuid import uuid4

from app.models.web_research_models import WebResearchError
from .control_client import ControlClient

HEALTH_TIMEOUT = 1.8
# 10 MiB 图片在慢网取回可能远超 40 s；三处必须成对（spec P0-5 / AC-I20）：
# 前端 browserTools 60 000 ms、这里 55 s、主进程 resourceFetch 55 000 ms。
# 只改前端不改后端等于没改——链路会被最小的一处掐断，且错误码会伪装成
# upstream_timeout。
FETCH_TIMEOUT_S = 55
# 视频（T5）单独一档：100 MiB 的真实现场视频在慢网远超 55 s。**禁止**把
# FETCH_TIMEOUT_S 改成 185 —— 那会让图片链的三端等式（前端 60 000 / 这里 55 /
# 主进程 55 000）失效。新档位靠 `fetch_resource(timeout_s=...)` 传入，缺省仍走
# FETCH_TIMEOUT_S，故既有调用方零改动（spec §3.3.2 超时档位表）。
SAVE_MEDIA_TIMEOUT_S = 185
HEALTH_CACHE_SECONDS = 30


class WorkspaceDriver(Protocol):
    async def available(self) -> bool: ...
    async def health(self, run_id: str | None = None) -> dict: ...
    async def consent_granted(self, run_id: str | None = None) -> bool: ...
    async def command(self, run_id: str, type: str, args: dict | None = None,
                      tab_id: str | None = None, timeout_s: float = 20,
                      command_id: str | None = None,
                      project_id: str | None = None) -> dict: ...
    async def cancel_command(self, command_id: str) -> None: ...
    async def release(self, run_id: str) -> None: ...
    async def approval_create(self, run_id: str, kind: str, reason: str,
                              target: dict | None = None) -> str: ...
    async def approval_wait(self, approval_id: str, wait_ms: int) -> str: ...
    async def approval_cancel(self, approval_id: str) -> None: ...
    async def fetch_resource(self, tab_id: str, url: str, kind: str,
                             max_bytes: int, timeout_s: float | None = None) -> dict: ...


class HttpWorkspaceDriver:
    """真实实现；每个方法一条控制服务请求（见 §6.2）。"""

    def __init__(self, client=None):
        self.client = client or ControlClient()
        self._health = None  # (monotonic, payload|None)

    def configured(self):
        return self.client.configured()

    async def health(self, run_id=None):
        params = {"run_id": run_id} if run_id else None
        payload = await self.client.request(
            "GET", "/v1/health", timeout=HEALTH_TIMEOUT, params=params)
        self._health = (time.monotonic(), payload)
        return payload

    async def available(self):
        """可达 + 未被闸门锁定；30 s 缓存，仅用于能力探测（§4.3.2）。"""
        if not self.client.configured():
            return False
        cached = self._health
        if cached and time.monotonic() - cached[0] < HEALTH_CACHE_SECONDS:
            return bool(cached[1]) and not cached[1].get("locked")
        try:
            payload = await self.health()
        except WebResearchError:
            self._health = (time.monotonic(), None)
            return False
        return bool(payload.get("ok", True)) and not payload.get("locked")

    async def consent_granted(self, run_id=None):
        payload = await self.health(run_id)
        return bool((payload.get("consent") or {}).get("granted"))

    async def command(self, run_id, type, args=None, tab_id=None,
                      timeout_s=20, command_id=None, project_id=None):
        body = {"id": command_id or str(uuid4()), "run_id": run_id,
                "type": type, "args": args or {},
                "timeout_ms": int(timeout_s * 1000)}
        if tab_id:
            body["tab_id"] = tab_id
        if project_id:
            body["project_id"] = project_id
        payload = await self.client.request(
            "POST", "/v1/commands", json=body, timeout=timeout_s + 5)
        return payload.get("result") or {}

    async def cancel_command(self, command_id):
        try:
            await self.client.request("DELETE", f"/v1/commands/{command_id}",
                                      timeout=3)
        except WebResearchError:
            pass

    async def release(self, run_id):
        try:
            await self.client.request("POST", "/v1/control/release",
                                      json={"run_id": run_id}, timeout=3)
        except WebResearchError:
            pass

    async def approval_create(self, run_id, kind, reason, target=None):
        body = {"run_id": run_id, "kind": kind, "reason": reason}
        if target:
            body["target"] = target
        payload = await self.client.request("POST", "/v1/approvals",
                                            json=body, timeout=5)
        return payload["approval_id"]

    async def approval_wait(self, approval_id, wait_ms):
        payload = await self.client.request(
            "GET", f"/v1/approvals/{approval_id}", params={"wait_ms": wait_ms},
            timeout=wait_ms / 1000 + 5)
        return payload.get("status", "pending")

    async def approval_cancel(self, approval_id):
        try:
            await self.client.request("DELETE", f"/v1/approvals/{approval_id}",
                                      timeout=3)
        except WebResearchError:
            pass

    async def fetch_resource(self, tab_id, url, kind, max_bytes,
                             timeout_s=None):
        # 超时入参透传到控制服务的 request timeout（主进程 `timeout_ms` 同源），
        # 缺省 FETCH_TIMEOUT_S 保持图片链不变。
        timeout = timeout_s or FETCH_TIMEOUT_S
        return await self.client.request(
            "POST", "/v1/resources/fetch", timeout=timeout, binary=True,
            json={"tab_id": tab_id, "url": url, "kind": kind,
                  "max_bytes": max_bytes, "timeout_ms": int(timeout * 1000)})
