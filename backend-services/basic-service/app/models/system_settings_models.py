"""
Pydantic models for the System Settings API.

These models define the request/response shapes for the /api/system-settings endpoints.
Downstream consumers (frontend proxy, UI panels) depend on these shapes.
"""

from typing import Any, Dict, List, Literal, Optional
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator


def valid_proxy_url(value) -> bool:
    """http(s)://host:port，可带 userinfo；与传输侧解析口径一致（D-17）。"""
    if not isinstance(value, str) or len(value) > 512:
        return False
    if value == "":
        # 空值表示“没有自定义代理”（auto 模式可用环境/系统代理）。
        return True
    if any(ord(character) < 33 for character in value):
        return False
    try:
        parts = urlsplit(value)
        parts.port
    except ValueError:
        return False
    return (parts.scheme.lower() in {"http", "https"}
            and bool(parts.hostname) and parts.port is not None
            and parts.path in {"", "/"}
            and not parts.query and not parts.fragment)


# ── Category metadata ──

class SettingsCategoryInfo(BaseModel):
    """Metadata for a single settings category."""
    name: str
    label: str
    description: str


# ── Setting response models ──

class SystemSettingResponse(BaseModel):
    """Response model for a single system setting."""
    key: str
    value: Any
    default_value: Any
    value_type: str
    description: Optional[str] = None
    updated_at: Optional[str] = None
    updated_by: Optional[str] = None


class CategorySettingsResponse(BaseModel):
    """Response model for all settings in a category."""
    success: bool
    category: str
    settings: List[SystemSettingResponse]


class CategoriesListResponse(BaseModel):
    """Response model for the categories list endpoint."""
    success: bool
    categories: List[SettingsCategoryInfo]


# ── Request models ──

class UpdateSettingRequest(BaseModel):
    """Request to update a single setting value."""
    value: Any


class BatchUpdateSettingsRequest(BaseModel):
    """Request to batch-update multiple settings within a category."""
    settings: Dict[str, Any]


# ── Audit log models ──

class AuditLogEntry(BaseModel):
    """A single audit log record."""
    id: str
    setting_type: str
    category: Optional[str] = None
    key: Optional[str] = None
    action: str
    changed_by: Optional[str] = None
    changed_at: str


class AuditLogResponse(BaseModel):
    """Response model for the audit log query endpoint."""
    success: bool
    logs: List[AuditLogEntry]
    total: int


# ── Per-category nested validators ──
#
# These models are used by `validate_setting_payload()` to enforce numeric
# bounds before the system-settings router writes a value to the DB. They
# intentionally use `extra='allow'` so YAML templates can introduce new
# sub-keys without breaking older deployments — only the *declared* fields
# are validated.

class TTSConcurrency(BaseModel):
    model_config = ConfigDict(extra='allow')
    concurrent_threads: int = Field(ge=1, le=10)
    max_concurrent_threads: int = Field(ge=1, le=20)
    request_timeout: int = Field(ge=5, le=120)
    batch_timeout: int = Field(ge=60, le=600)


class TTSRetry(BaseModel):
    model_config = ConfigDict(extra='allow')
    max_attempts: int = Field(ge=0, le=10)
    delay_seconds: int = Field(ge=1, le=30)
    backoff_factor: int = Field(ge=1, le=5)


class TTSLimits(BaseModel):
    model_config = ConfigDict(extra='allow')
    max_segments_per_batch: int = Field(ge=10, le=200)
    max_text_length_per_segment: int = Field(ge=1000, le=10_000)
    max_total_text_length: int = Field(ge=10_000, le=500_000)


class TTSLoggingConfig(BaseModel):
    model_config = ConfigDict(extra='allow')
    enable_detailed_logs: bool
    log_progress_interval: int = Field(ge=1, le=100)
    log_level: Literal['DEBUG', 'INFO', 'WARNING', 'ERROR']


class WatermarkRemoval(BaseModel):
    """Concurrency / batching for watermark removal worker pool.

    Cross-field invariant: ``concurrent_threads`` must not exceed
    ``max_concurrent_threads`` — otherwise the scheduler could request more
    threads than the pool ceiling and silently starve work.
    """
    model_config = ConfigDict(extra='allow')
    concurrent_threads: int = Field(ge=1, le=20)
    max_concurrent_threads: int = Field(ge=1, le=30)
    batch_size: int = Field(ge=10, le=200)
    batch_timeout: int = Field(ge=10, le=300)

    @model_validator(mode='after')
    def _check_concurrency_ordering(self) -> 'WatermarkRemoval':
        if self.concurrent_threads > self.max_concurrent_threads:
            raise ValueError(
                f"concurrent_threads ({self.concurrent_threads}) cannot exceed "
                f"max_concurrent_threads ({self.max_concurrent_threads})"
            )
        return self


class WatermarkLogging(BaseModel):
    model_config = ConfigDict(extra='allow')
    enable_detailed_logs: bool
    log_progress_interval: int = Field(ge=1, le=1000)
    log_level: Literal['DEBUG', 'INFO', 'WARNING', 'ERROR']
    enable_thread_logging: bool


# Map: category -> (key -> validator). Add upload/watermark/etc here as they
# get explicit bounds; absent (category, key) pairs fall through unvalidated.
CATEGORY_KEY_VALIDATORS: Dict[str, Dict[str, type[BaseModel]]] = {
    'tts': {
        'concurrency': TTSConcurrency,
        'retry': TTSRetry,
        'limits': TTSLimits,
        'logging': TTSLoggingConfig,
        # 'voices' is a freeform list; validated by VoiceListEditor on the FE.
    },
    'watermark': {
        'removal': WatermarkRemoval,
        'logging': WatermarkLogging,
    },
}


AGENT_VISION_BOOLEANS = frozenset({"enabled", "probe_enabled", "visual_spot_check"})
# §6.4 的逐键范围；越界一律 `setting_out_of_range`。
AGENT_VISION_INT_RANGES = {
    "max_images_per_call": (1, 6),
    "max_image_side_px": (512, 1600),
    "max_image_bytes": (102400, 1572864),
    "max_input_bytes": (1048576, 33554432),
    "frame_sample_count": (1, 6),
    "daily_call_cap": (1, 1000000),
    "daily_image_cap": (1, 1000000),
    "request_timeout_seconds": (10, 120),
    "cache_ttl_days": (0, 30),
}
# `probe` 是唯一嵌套对象键；子键逐项范围校验。
AGENT_VISION_PROBE_RANGES = {
    "black_min_seconds": (0.1, 5.0),
    "silence_min_seconds": (0.5, 10.0),
    "loudness_target_lufs": (-24.0, -9.0),
    "loudness_tolerance": (1.0, 10.0),
    "true_peak_max_dbtp": (-6.0, 0.0),
}


def _check_range(value: Any, low: float, high: float, adapter) -> None:
    checked = adapter.validate_python(value)
    if not low <= checked <= high:
        raise ValueError("setting_out_of_range")


def _validate_agent_vision_setting(key: str, value: Any) -> None:
    """视觉审阅设置的逐键校验（spec §6.4）。"""
    from pydantic import StrictBool, StrictFloat, StrictInt, TypeAdapter

    if key in AGENT_VISION_BOOLEANS:
        TypeAdapter(StrictBool).validate_python(value)
        return
    if key in AGENT_VISION_INT_RANGES:
        low, high = AGENT_VISION_INT_RANGES[key]
        _check_range(value, low, high, TypeAdapter(StrictInt))
        return
    if key == "probe":
        if not isinstance(value, dict):
            raise ValueError("setting_out_of_range")
        for name, raw in value.items():
            bounds = AGENT_VISION_PROBE_RANGES.get(name)
            if bounds is None:
                raise ValueError("unknown_vision_setting")
            _check_range(raw, bounds[0], bounds[1],
                         TypeAdapter(StrictFloat | StrictInt))
        return
    raise ValueError("unknown_vision_setting")


AGENT_HOST_BOOLEANS = frozenset({"enabled", "shell_enabled", "fs_enabled",
                                "egress_enabled"})
AGENT_HOST_INT_RANGES = {
    "shell_timeout_s": (1, 600),
    "shell_max_output_kb": (8, 512),
    "fs_max_bytes": (1024, 1048576),
    "egress_max_bytes": (65536, 67108864),
    "egress_max_per_turn": (1, 1000000),
    "egress_max_per_minute": (1, 60000),
    "audit_log_retention_days": (1, 365),
}
AGENT_HOST_ENUMS = {
    "shell_scope": {"workspace", "host"},
    "egress_mode": {"strict", "balanced", "open"},
}
AGENT_HOST_PATTERN_LISTS = {"egress_allow_hosts": 50, "egress_deny_hosts": 50}
AGENT_HOST_ROOT_LISTS = {"host_read_roots": 10, "host_write_roots": 10}


def _validate_agent_host_setting(key: str, value: Any) -> None:
    """本机能力设置的逐键校验（agent-general-assistant §4.9）。

    四个数组键在既有校验器里没有同类先例（只有 bool / int-range / float /
    enum / proxy-url / dict-of-ranges），因此这里从零写四个校验器：不校验就会
    出现"存进去的路径永远匹配不上"的静默故障。
    """
    from pydantic import StrictBool, StrictInt, TypeAdapter

    if key in AGENT_HOST_BOOLEANS:
        TypeAdapter(StrictBool).validate_python(value)
        return
    if key in AGENT_HOST_INT_RANGES:
        low, high = AGENT_HOST_INT_RANGES[key]
        _check_range(value, low, high, TypeAdapter(StrictInt))
        return
    if key in AGENT_HOST_ENUMS:
        if value not in AGENT_HOST_ENUMS[key]:
            raise ValueError("setting_out_of_range")
        return
    if key in AGENT_HOST_PATTERN_LISTS:
        _validate_patterns(value, AGENT_HOST_PATTERN_LISTS[key])
        return
    if key == "egress_allow_ports":
        _validate_ports(value)
        return
    if key in AGENT_HOST_ROOT_LISTS:
        _validate_absolute_paths(value, AGENT_HOST_ROOT_LISTS[key])
        return
    raise ValueError("unknown_host_setting")


def _validate_patterns(value, maximum):
    """fnmatch 主机模式：非空字符串、≤253 字符、无空白/控制字符、条数上限。"""
    import re

    if not isinstance(value, list) or len(value) > maximum:
        raise ValueError("setting_out_of_range")
    allowed = re.compile(r"^[A-Za-z0-9.*?\[\]_:/-]{1,253}$")
    for item in value:
        if not isinstance(item, str) or not allowed.match(item):
            raise ValueError("setting_out_of_range")


def _validate_ports(value):
    """端口数组：整数 1-65535、去重后 ≤20 条（去重由调用方存取语义保证）。"""
    if not isinstance(value, list) or len(value) > 20:
        raise ValueError("setting_out_of_range")
    for item in value:
        if isinstance(item, bool) or not isinstance(item, int):
            raise ValueError("setting_out_of_range")
        if not 1 <= item <= 65535:
            raise ValueError("setting_out_of_range")


def _validate_absolute_paths(value, maximum):
    """路径根：必须绝对路径且 ≤10 条；相对路径存进去只会永远匹配不上。"""
    from pathlib import Path

    if not isinstance(value, list) or len(value) > maximum:
        raise ValueError("setting_out_of_range")
    for item in value:
        if not isinstance(item, str) or not item.strip():
            raise ValueError("setting_out_of_range")
        if not Path(item).expanduser().is_absolute():
            raise ValueError("setting_out_of_range")


BROWSER_WORKSPACE_BOOLEANS = frozenset({
    "enabled", "agent_enabled", "follow_agent", "confirm_risky_actions",
    "agent_allow_private_network", "media_save_enabled"})
BROWSER_WORKSPACE_INT_RANGES = {
    "session_cookie_ttl_days": (0, 90), "max_tabs": (2, 12),
    "agent_max_tabs": (1, 5), "max_elements": (20, 120),
    "max_actions_per_run": (10, 1000000), "idle_release_seconds": (15, 300),
    "media_max_bytes": (1024, 104857600),
}
BROWSER_WORKSPACE_ENUMS = {
    "agent_profile_mode": {"shared", "anonymous"},
    "search_engine": {"bing", "google", "baidu", "duckduckgo"},
}


def _validate_browser_workspace_setting(key: str, value: Any) -> None:
    """浏览器工作台设置的逐键校验（agent-browser-workspace §4.7）。

    `consent_granted_at` 刻意**不在**白名单：授权只存主进程 profiles.json（R1-4），
    任何经 system_settings 写授权的尝试都落到 unknown_browser_workspace_setting。
    """
    from pydantic import StrictBool, StrictInt, TypeAdapter

    if key in BROWSER_WORKSPACE_BOOLEANS:
        TypeAdapter(StrictBool).validate_python(value)
        return
    if key in BROWSER_WORKSPACE_INT_RANGES:
        low, high = BROWSER_WORKSPACE_INT_RANGES[key]
        _check_range(value, low, high, TypeAdapter(StrictInt))
        return
    if key in BROWSER_WORKSPACE_ENUMS:
        if value not in BROWSER_WORKSPACE_ENUMS[key]:
            raise ValueError("setting_out_of_range")
        return
    if key == "agent_deny_hosts":
        _validate_deny_hosts(value)
        return
    raise ValueError("unknown_browser_workspace_setting")


def _validate_deny_hosts(value):
    """后缀匹配的主机名：小写字母数字/点/连字符，≤100 条。"""
    import re

    if not isinstance(value, list) or len(value) > 100:
        raise ValueError("setting_out_of_range")
    allowed = re.compile(r"^[a-z0-9][a-z0-9.-]{0,252}$")
    for item in value:
        if not isinstance(item, str) or not allowed.match(item):
            raise ValueError("setting_out_of_range")


def validate_setting_payload(
    category: str, key: str, value: Any,
) -> None:
    """Raise ValidationError / ValueError if a known key is out of bounds.

    No-op for unknown categories or keys — keeps the validator additive so
    new settings panels don't have to declare bounds before shipping.
    """
    if category == "agent_vision":
        # 与 agent_toolkit 分支同构：布尔 StrictBool、区间 StrictInt/Float、
        # 未知键 unknown_vision_setting、越界 setting_out_of_range（§6.4）。
        _validate_agent_vision_setting(key, value)
        return
    if category == "agent_toolkit":
        # 与 web_research 分支同构：布尔 StrictBool、区间 StrictInt、
        # 未知键 unknown_toolkit_setting、越界/枚举非法 setting_out_of_range
        # （复用既有码，spec §5.4）。
        from pydantic import TypeAdapter, StrictBool, StrictInt
        booleans = {"enabled", "workspace_enabled", "documents_enabled",
                    "analysis_enabled", "memory_enabled",
                    "crew_enabled", "auto_compact", "yolo_mode"}
        ranges = {"workspace_quota_mb": (16, 2048), "max_file_mb": (1, 128),
                  "document_max_pages": (1, 5000),
                  "document_max_chars": (10000, 10000000),
                  "analysis_timeout_seconds": (5, 60),
                  "analysis_max_output_kb": (8, 512),
                  "memory_max_entries": (20, 1000),
                  "memory_retention_days": (0, 3650),
                  "plan_max_steps": (4, 20),
                  "crew_max_parallel": (1, 3),
                  "crew_member_timeout_s": (30, 86400)}
        if key in booleans:
            TypeAdapter(StrictBool).validate_python(value)
        elif key == "auto_compact_ratio":
            from pydantic import StrictFloat
            checked = TypeAdapter(StrictFloat | StrictInt).validate_python(value)
            if not 0.6 <= checked <= 0.9:
                raise ValueError("setting_out_of_range")
        elif key in ranges:
            checked = TypeAdapter(StrictInt).validate_python(value)
            low, high = ranges[key]
            if not low <= checked <= high:
                raise ValueError("setting_out_of_range")
        elif key == "document_digest_model":
            if value not in {"fast", "research"}:
                raise ValueError("setting_out_of_range")
        else:
            raise ValueError("unknown_toolkit_setting")
        return
    if category == "browser_workspace":
        _validate_browser_workspace_setting(key, value)
        return
    if category == "agent_host":
        # 与 agent_toolkit / web_research 分支同构：布尔 StrictBool、区间
        # StrictInt、枚举、四个数组校验器；未知键 unknown_host_setting。
        _validate_agent_host_setting(key, value)
        return
    if category == "web_research":
        from pydantic import TypeAdapter, StrictBool, StrictInt
        booleans = {"enabled", "browser_enabled", "downloads_enabled",
                    "respect_robots", "use_research_model"}
        ranges = {"context_window_tokens": (16384, 1048576),
                  "research_context_window_tokens": (4096, 1048576),
                  "global_concurrency": (1, 3), "max_sources": (2, 5),
                  "artifact_retention_days": (1, 30)}
        if key in booleans:
            TypeAdapter(StrictBool).validate_python(value)
        elif key in ranges:
            checked = TypeAdapter(StrictInt).validate_python(value)
            low, high = ranges[key]
            if not low <= checked <= high:
                raise ValueError("setting_out_of_range")
        elif key == "proxy_mode":
            if value not in {"auto", "direct", "custom"}:
                raise ValueError("setting_out_of_range")
        elif key == "custom_proxy_url":
            # 保存期即校验 http(s)://host:port，避免用户存下必然失败的代理（D-17）。
            if not valid_proxy_url(value):
                raise ValueError("setting_out_of_range")
        elif key == "tavily_api_keys":
            raise ValueError("use_credentials_endpoint")
        else:
            raise ValueError("unknown_research_setting")
        return
    cat = CATEGORY_KEY_VALIDATORS.get(category)
    if not cat:
        return
    model = cat.get(key)
    if model is None:
        return
    if not isinstance(value, dict):
        raise ValueError(
            f"Setting {category}.{key} expects an object, got {type(value).__name__}",
        )
    model.model_validate(value)
