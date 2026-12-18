"""
Service for managing system settings stored in PostgreSQL.

Provides an in-memory cache for fast synchronous reads and async write-through
to the database. Handles hot-reload by updating the cache immediately after DB writes.

Audit logging is integrated — every mutation records a SettingsAuditLog entry.
"""

import os
import copy
from typing import Any, Dict, List, Optional

import yaml
from sqlalchemy import select
from pydantic import BaseModel

from app.models.db_models import SystemSetting, SettingsAuditLog
from app.database import async_session_factory
from app.logger import get_logger

logger = get_logger(__name__)


# ── Pydantic response model for API consumption ──

class SystemSettingInternal(BaseModel):
    """Internal response model for a single system setting (service layer).

    Includes id and category fields for internal use. The API-level
    SystemSettingResponse in system_settings_models.py is a slimmed-down
    version without these fields.
    """
    id: str
    category: str
    key: str
    value: Any
    default_value: Any
    value_type: str
    description: Optional[str] = None
    updated_at: Optional[str] = None
    updated_by: Optional[str] = None


# ── YAML-to-DB mapping ──
# Maps each YAML config file to (yaml_root_key, [(yaml_section, db_category, db_key), ...])
# yaml_root_key is the top-level key in the YAML file (None if keys are at root level)

RESEARCH_DEFAULTS = {
    "enabled": True, "browser_enabled": True, "downloads_enabled": True,
    "respect_robots": True, "use_research_model": False,
    # v2 评审裁定：默认 128000 与被替代的 agent.ts 硬编码持平，
    # 不得借本设计把既有纯剪辑回合的默认上下文静默减半（R-V2-04）。
    "context_window_tokens": 128000,
    # 研究模型独立窗口，默认 32768 与整合输入推导上限匹配（R-V2-03）。
    "research_context_window_tokens": 32768,
    "global_concurrency": 3, "max_sources": 4,
    "proxy_mode": "auto", "custom_proxy_url": "",
    "artifact_retention_days": 7, "tavily_api_keys": None,
}


def research_settings():
    """未保存键使用出厂值；None 凭证表示继承 env。"""
    values = RESEARCH_DEFAULTS.copy()
    values.update(system_settings_service.get_category("web_research"))
    return values



# Agent 通用工具集（docs/plans/agent-general-toolkit/spec.md §5.4）。
# `analysis_enabled` 默认关闭：沙箱只有墙钟超时、无内存上限，必须显式开启。
AGENT_TOOLKIT_DEFAULTS = {
    "enabled": True,
    "workspace_enabled": True,
    "documents_enabled": True,
    "analysis_enabled": False,
    "memory_enabled": True,
    "workspace_quota_mb": 256,
    "max_file_mb": 32,
    "document_max_pages": 800,
    "document_max_chars": 2000000,
    "document_digest_model": "fast",
    "analysis_timeout_seconds": 20,
    "analysis_max_output_kb": 64,
    "memory_max_entries": 200,
    "memory_retention_days": 180,
    "plan_max_steps": 20,
    # 研究小队与会话记忆（docs/plans/agent-research-crew-and-context-memory §6）。
    "crew_enabled": True,
    "crew_max_parallel": 3,
    "crew_member_timeout_s": 3600,
    "auto_compact": True,
    "auto_compact_ratio": 0.75,
    # 全自动模式（YOLO）：出厂关闭，见 agent-yolo-autonomous-mode §7.1。
    "yolo_mode": False,
}

# 读取时把库里残留的越界值夹取回区间（写入由 validate_setting_payload 拒绝）。
AGENT_TOOLKIT_CLAMPS = {
    "crew_max_parallel": (1, 3),
    "crew_member_timeout_s": (30, 86400),
    "auto_compact_ratio": (0.6, 0.9),
}


def toolkit_settings():
    """未保存键使用出厂值（总开关语义由各能力闸门自行组合）。

    `update_plan` / `ask_user` 是纯前端工具（不触达
    `/api/agent-toolkit/*`），**不受**总开关影响（spec §5.4 R-29）。
    """
    values = AGENT_TOOLKIT_DEFAULTS.copy()
    values.update(system_settings_service.get_category("agent_toolkit"))
    for key, (low, high) in AGENT_TOOLKIT_CLAMPS.items():
        try:
            number = float(values[key])
        except (TypeError, ValueError):
            values[key] = AGENT_TOOLKIT_DEFAULTS[key]
            continue
        clamped = min(max(number, low), high)
        if clamped != number:
            logger.warning("agent_toolkit setting %s=%r out of range, clamped",
                           key, values[key])
        values[key] = type(AGENT_TOOLKIT_DEFAULTS[key])(clamped)
    return values


# 视觉审阅与成品自检（docs/plans/agent-visual-review/spec.md §6.4）。
# 只放**后端**设置：`check_timeline` 的 5 个阈值是前端常量（LINT_DEFAULTS），
# 不进这里、也到不了后端（P1-6）。
AGENT_VISION_DEFAULTS = {
    "enabled": True,
    "probe_enabled": True,
    "visual_spot_check": True,
    "max_images_per_call": 4,
    "max_image_side_px": 1280,
    "max_image_bytes": 409600,
    "max_input_bytes": 8388608,
    "frame_sample_count": 4,
    "daily_call_cap": 100000,
    "daily_image_cap": 500000,
    "request_timeout_seconds": 45,
    "cache_ttl_days": 7,
    "probe": {
        "black_min_seconds": 0.3,
        "silence_min_seconds": 2.0,
        "loudness_target_lufs": -16,
        "loudness_tolerance": 4,
        "true_peak_max_dbtp": -1.0,
    },
}


def agent_vision_settings():
    """未保存键使用出厂值；`probe` 块逐键合并，缺项不会整块丢失。"""
    values = {key: value for key, value in AGENT_VISION_DEFAULTS.items()
              if key != "probe"}
    saved = system_settings_service.get_category("agent_vision") or {}
    values.update({key: value for key, value in saved.items()
                   if key != "probe"})
    probe = dict(AGENT_VISION_DEFAULTS["probe"])
    probe.update(saved.get("probe") or {})
    values["probe"] = probe
    return values


# 本机能力层（通用 Agent 能力）出厂值：docs/plans/agent-general-assistant
# spec.md §4.9。`shell_enabled` 是本机全权限执行，**不是沙箱**；收窄默认根只
# 减少暴露面，不构成隔离（R-G01）。
AGENT_HOST_DEFAULTS = {
    "enabled": True,
    "shell_enabled": True,
    "shell_scope": "workspace",
    "shell_timeout_s": 120,
    "shell_max_output_kb": 64,
    "fs_enabled": True,
    "fs_max_bytes": 32768,
    "egress_enabled": True,
    "egress_mode": "balanced",
    "egress_allow_hosts": [],
    "egress_deny_hosts": [],
    "egress_allow_ports": [],
    "egress_max_bytes": 8388608,
    "egress_max_per_turn": 100000,
    "egress_max_per_minute": 6000,
    # 空数组 = 由 agent_host_settings() 填入项目工作区 + 素材根（不含 ~）。
    "host_read_roots": [],
    "host_write_roots": [],
    "audit_log_retention_days": 30,
}

AGENT_HOST_CLAMPS = {
    "shell_timeout_s": (1, 600),
    "shell_max_output_kb": (8, 512),
    "fs_max_bytes": (1024, 1048576),
    "egress_max_bytes": (65536, 67108864),
    "egress_max_per_turn": (1, 1000000),
    "egress_max_per_minute": (1, 60000),
    "audit_log_retention_days": (1, 365),
}


def agent_host_settings():
    """未保存键使用出厂值；路径根为空时由 `agent_host.settings` 补动态默认。"""
    from app.services.agent_host.settings import agent_host_settings as load

    return load()


# 浏览器工作台（docs/plans/agent-browser-workspace/spec.md §4.7）。
# 这些是**用户偏好**，不是对抗性边界：授权/审批/恒确认档/端口封禁在主进程，
# 后端设置对本机无鉴权，`bash` 理论上可改写（R2-11）。授权**不在**这里（R1-4）。
BROWSER_WORKSPACE_DEFAULTS = {
    "enabled": True,
    "agent_enabled": True,
    "agent_profile_mode": "shared",
    "follow_agent": True,
    "confirm_risky_actions": True,
    "agent_deny_hosts": [],
    "agent_allow_private_network": False,
    "session_cookie_ttl_days": 30,
    "max_tabs": 8,
    "agent_max_tabs": 3,
    "max_elements": 60,
    "max_actions_per_run": 100000,
    "idle_release_seconds": 45,
    "search_engine": "bing",
    # 视频闭集通道（agent-realtime-material-sourcing §4.2）：关闭时
    # `browser_save_video` 应从注册表移出，而不是运行时报错；上限超过
    # `resources.LIMITS['media']` 时以 LIMITS 为准（取最小，不取配置值）。
    "media_save_enabled": True,
    "media_max_bytes": 104857600,
}

BROWSER_WORKSPACE_CLAMPS = {
    "session_cookie_ttl_days": (0, 90),
    "max_tabs": (2, 12),
    "agent_max_tabs": (1, 5),
    "max_elements": (20, 120),
    "max_actions_per_run": (10, 1000000),
    "idle_release_seconds": (15, 300),
    "media_max_bytes": (1024, 104857600),   # 100 MiB 是硬上限，配置只能调小
}


def browser_workspace_settings():
    """未保存键用出厂值；读路径二次夹取（库里的旧行可能是手改的）。"""
    values = dict(BROWSER_WORKSPACE_DEFAULTS)
    values.update(system_settings_service.get_category("browser_workspace") or {})
    values = _clamped(values, BROWSER_WORKSPACE_DEFAULTS,
                      BROWSER_WORKSPACE_CLAMPS)
    values["agent_deny_hosts"] = list(values.get("agent_deny_hosts") or [])[:100]
    return values


def _clamped(values, defaults, clamps):
    """读取时把库里残留的越界值夹回区间（写入由校验器拒绝）。"""
    for key, (low, high) in clamps.items():
        try:
            number = float(values[key])
        except (TypeError, ValueError):
            values[key] = defaults[key]
            continue
        clamped = min(max(number, low), high)
        if clamped != number:
            logger.warning("agent_host setting %s=%r out of range, clamped",
                           key, values[key])
        values[key] = type(defaults[key])(clamped)
    return values


YAML_TO_DB_MAPPING: List[Dict[str, Any]] = [
    # 视觉审阅：除 `probe` 块外都是标量；`probe` 是唯一嵌套对象（§6.4）。
    {"file": "agent-vision-config.yaml", "root_key": "agent_vision",
     "mappings": [
         *[{"yaml_keys": [key], "category": "agent_vision",
            "db_key": key, "is_nested": True, "scalar": True,
            "value_type": "scalar", "description": key}
           for key in AGENT_VISION_DEFAULTS if key != "probe"],
         {"yaml_keys": ["probe"], "category": "agent_vision",
          "db_key": "probe", "is_nested": True, "value_type": "object",
          "description": "probe thresholds (black/silence/loudness)"},
     ]},
    {"file": "agent-toolkit-config.yaml", "root_key": "agent_toolkit",
     "mappings": [{"yaml_keys": [key], "category": "agent_toolkit",
                   "db_key": key, "is_nested": True, "scalar": True,
                   "value_type": "scalar", "description": key}
                  for key in AGENT_TOOLKIT_DEFAULTS]},
    {"file": "agent-host-config.yaml", "root_key": "agent_host",
     "mappings": [{"yaml_keys": [key], "category": "agent_host",
                   "db_key": key, "is_nested": True, "scalar": True,
                   "value_type": "scalar", "description": key}
                  for key in AGENT_HOST_DEFAULTS]},
    {"file": "browser-workspace-config.yaml", "root_key": "browser_workspace",
     "mappings": [{"yaml_keys": [key], "category": "browser_workspace",
                   "db_key": key, "is_nested": True, "scalar": True,
                   "value_type": "scalar", "description": key}
                  for key in BROWSER_WORKSPACE_DEFAULTS]},
    {"file": "web-research-config.yaml", "root_key": "web_research",
     "mappings": [{"yaml_keys": [key], "category": "web_research",
                   "db_key": key, "is_nested": True, "scalar": True,
                   "value_type": "scalar", "description": key}
                  for key in RESEARCH_DEFAULTS]},
    {
        "file": "batch_tts_config.yaml",
        "root_key": "batch_tts",
        "mappings": [
            {
                "yaml_keys": ["concurrent_threads", "max_concurrent_threads", "request_timeout", "batch_timeout"],
                "category": "tts",
                "db_key": "concurrency",
                "value_type": "object",
                "description": "TTS concurrent processing and timeout settings",
            },
            {
                "yaml_keys": ["retry"],
                "category": "tts",
                "db_key": "retry",
                "value_type": "object",
                "description": "TTS retry configuration",
                "is_nested": True,
            },
            {
                "yaml_keys": ["logging"],
                "category": "tts",
                "db_key": "logging",
                "value_type": "object",
                "description": "TTS logging configuration",
                "is_nested": True,
            },
            {
                "yaml_keys": ["limits"],
                "category": "tts",
                "db_key": "limits",
                "value_type": "object",
                "description": "TTS resource limits",
                "is_nested": True,
            },
        ],
    },
    {
        "file": "batch_tts_config.yaml",
        "root_key": "voice_types",
        "mappings": [
            {
                "yaml_keys": ["volcano"],
                "extract_path": "voices",
                "category": "tts",
                "db_key": "voices",
                "value_type": "array",
                "description": "TTS voice list (Volcano engine voices)",
            },
        ],
    },
    {
        "file": "youtube.yaml",
        "root_key": None,
        "mappings": [
            {"yaml_keys": ["download"], "category": "youtube", "db_key": "download", "value_type": "object", "description": "YouTube download configuration", "is_nested": True},
            {"yaml_keys": ["upload"], "category": "youtube", "db_key": "upload", "value_type": "object", "description": "YouTube upload configuration", "is_nested": True},
            {"yaml_keys": ["quality"], "category": "youtube", "db_key": "quality", "value_type": "object", "description": "YouTube quality configuration", "is_nested": True},
            {"yaml_keys": ["file_management"], "category": "youtube", "db_key": "file_management", "value_type": "object", "description": "YouTube file management configuration", "is_nested": True},
            {"yaml_keys": ["logging"], "category": "youtube", "db_key": "logging", "value_type": "object", "description": "YouTube logging configuration", "is_nested": True},
        ],
    },
    {
        "file": "upload-config.yaml",
        "root_key": None,
        "mappings": [
            {"yaml_keys": ["concurrent_upload"], "category": "upload", "db_key": "concurrent_upload", "value_type": "object", "description": "Concurrent upload settings", "is_nested": True},
            {"yaml_keys": ["file_size_limits"], "category": "upload", "db_key": "file_size_limits", "value_type": "object", "description": "File size limits", "is_nested": True},
            {"yaml_keys": ["retry"], "category": "upload", "db_key": "retry", "value_type": "object", "description": "Upload retry configuration", "is_nested": True},
            {"yaml_keys": ["thumbnail"], "category": "upload", "db_key": "thumbnail", "value_type": "object", "description": "Thumbnail generation configuration", "is_nested": True},
            {"yaml_keys": ["temp_file_management"], "category": "upload", "db_key": "temp_file_management", "value_type": "object", "description": "Temporary file management configuration", "is_nested": True},
            {"yaml_keys": ["logging"], "category": "upload", "db_key": "logging", "value_type": "object", "description": "Upload logging configuration", "is_nested": True},
        ],
    },
    {
        "file": "watermark_removal_config.yaml",
        "root_key": "watermark_removal",
        "mappings": [
            {
                "yaml_keys": ["concurrent_threads", "max_concurrent_threads", "batch_size", "batch_timeout"],
                "category": "watermark",
                "db_key": "removal",
                "value_type": "object",
                "description": "Watermark removal processing configuration",
            },
            {
                "yaml_keys": ["logging"],
                "category": "watermark",
                "db_key": "logging",
                "value_type": "object",
                "description": "Watermark removal logging configuration",
                "is_nested": True,
            },
        ],
    },
    {
        "file": "video-analysis-config.yaml",
        "root_key": None,
        "mappings": [
            {"yaml_keys": ["queue_management"], "category": "video_analysis", "db_key": "queue_management", "value_type": "object", "description": "Video analysis queue management configuration", "is_nested": True},
            {"yaml_keys": ["vlm_processing"], "category": "video_analysis", "db_key": "vlm_processing", "value_type": "object", "description": "VLM processing configuration", "is_nested": True},
            {"yaml_keys": ["frame_extraction"], "category": "video_analysis", "db_key": "frame_extraction", "value_type": "object", "description": "Frame extraction configuration with duration-based strategy", "is_nested": True},
            {"yaml_keys": ["performance"], "category": "video_analysis", "db_key": "performance", "value_type": "object", "description": "Video analysis performance configuration", "is_nested": True},
            {"yaml_keys": ["temp_files"], "category": "video_analysis", "db_key": "temp_files", "value_type": "object", "description": "Video analysis temporary file configuration", "is_nested": True},
            {"yaml_keys": ["logging"], "category": "video_analysis", "db_key": "logging", "value_type": "object", "description": "Video analysis logging configuration", "is_nested": True},
        ],
    },
]


class SystemSettingsService:
    """Service for managing system settings with in-memory cache and DB persistence.

    Cache structure: Dict[category, Dict[key, value]]
    Example:
        {
            "tts": {
                "concurrency": {"concurrent_threads": 3, ...},
                "voices": [...],
            },
            "youtube": {
                "download": {"max_concurrent_downloads": 20, ...},
            },
        }
    """

    def __init__(self):
        self._cache: Dict[str, Dict[str, Any]] = {}
        self._loaded: bool = False

    # ── Cache loading ──

    async def load_all(self) -> None:
        """Load all settings from database into in-memory cache. Called at startup."""
        async with async_session_factory() as session:
            stmt = select(SystemSetting)
            result = await session.execute(stmt)
            settings = result.scalars().all()

        self._cache.clear()
        for setting in settings:
            if setting.category not in self._cache:
                self._cache[setting.category] = {}
            self._cache[setting.category][setting.key] = setting.value

        self._loaded = True
        total_keys = sum(len(v) for v in self._cache.values())
        logger.info(f"System settings loaded: {len(self._cache)} categories, {total_keys} keys")

    # ── Synchronous cache reads ──

    def get(self, category: str, key: str) -> Any:
        """Get a setting value from cache (synchronous).

        Returns None if category/key not found.
        """
        return self._cache.get(category, {}).get(key)

    def get_category(self, category: str) -> Dict[str, Any]:
        """Get all settings for a category from cache (synchronous).

        Returns empty dict if category not found.
        """
        return copy.deepcopy(self._cache.get(category, {}))

    # ── Async reads with metadata ──

    async def get_all(self) -> Dict[str, Dict[str, Any]]:
        """Get all settings. Loads from DB if not yet cached."""
        if not self._loaded:
            await self.load_all()
        return copy.deepcopy(self._cache)

    async def get_settings_by_category(self, category: str) -> List[SystemSettingInternal]:
        """Get all settings for a category with full metadata (for API responses)."""
        async with async_session_factory() as session:
            stmt = select(SystemSetting).where(SystemSetting.category == category)
            result = await session.execute(stmt)
            settings = result.scalars().all()

        return [
            SystemSettingInternal(
                id=str(s.id),
                category=s.category,
                key=s.key,
                value=s.value,
                default_value=s.default_value,
                value_type=s.value_type or "object",
                description=s.description,
                updated_at=s.updated_at.isoformat() if s.updated_at else None,
                updated_by=s.updated_by,
            )
            for s in settings
        ]

    # ── Mutations ──

    async def update_setting(self, category: str, key: str, value: Any, updated_by: str = "system") -> SystemSettingInternal:
        """Update a single setting: write DB -> refresh cache -> audit log.

        Raises ValueError if category+key not found.
        """
        async with async_session_factory() as session:
            stmt = select(SystemSetting).where(
                SystemSetting.category == category,
                SystemSetting.key == key,
            )
            result = await session.execute(stmt)
            setting = result.scalar_one_or_none()

            if not setting:
                raise ValueError(f"Setting not found: {category}.{key}")

            setting.value = value
            setting.updated_by = updated_by
            await session.commit()
            await session.refresh(setting)

            response = SystemSettingInternal(
                id=str(setting.id),
                category=setting.category,
                key=setting.key,
                value=setting.value,
                default_value=setting.default_value,
                value_type=setting.value_type or "object",
                description=setting.description,
                updated_at=setting.updated_at.isoformat() if setting.updated_at else None,
                updated_by=setting.updated_by,
            )

        # Refresh cache immediately
        if category not in self._cache:
            self._cache[category] = {}
        self._cache[category][key] = value

        # Audit log
        await self._log_audit("system_setting", category, key, "update", updated_by)

        # Sync to config.py Settings object for hot-reload
        await self.sync_to_settings_key(category, key, value)

        logger.info(f"Setting updated: {category}.{key} by {updated_by}")
        return response

    async def update_category(self, category: str, settings: Dict[str, Any], updated_by: str = "system") -> List[SystemSettingInternal]:
        """Batch update multiple settings within a category."""
        results = []
        for key, value in settings.items():
            try:
                result = await self.update_setting(category, key, value, updated_by)
                results.append(result)
            except ValueError:
                logger.warning(f"Skipping unknown setting during batch update: {category}.{key}")
        return results

    async def reset_to_defaults(self, category: str, updated_by: str = "system") -> List[SystemSettingInternal]:
        """Reset all settings in a category to their default values."""
        async with async_session_factory() as session:
            stmt = select(SystemSetting).where(SystemSetting.category == category)
            result = await session.execute(stmt)
            settings = result.scalars().all()

            responses = []
            for setting in settings:
                setting.value = setting.default_value
                setting.updated_by = updated_by

            await session.commit()

            # Refresh all
            for setting in settings:
                await session.refresh(setting)
                responses.append(SystemSettingInternal(
                    id=str(setting.id),
                    category=setting.category,
                    key=setting.key,
                    value=setting.value,
                    default_value=setting.default_value,
                    value_type=setting.value_type or "object",
                    description=setting.description,
                    updated_at=setting.updated_at.isoformat() if setting.updated_at else None,
                    updated_by=setting.updated_by,
                ))

        # Refresh cache — always initialize category dict even if load_all() wasn't called
        cat_cache = self._cache.setdefault(category, {})
        for resp in responses:
            cat_cache[resp.key] = resp.value

        # Audit log
        await self._log_audit("system_setting", category, None, "reset", updated_by)

        # Sync to config.py
        for resp in responses:
            await self.sync_to_settings_key(category, resp.key, resp.value)

        logger.info(f"Reset category '{category}' to defaults by {updated_by}")
        return responses

    async def reset_all_to_defaults(self, updated_by: str = "system") -> None:
        """Reset ALL settings to their default values."""
        async with async_session_factory() as session:
            stmt = select(SystemSetting)
            result = await session.execute(stmt)
            settings = result.scalars().all()

            for setting in settings:
                setting.value = setting.default_value
                setting.updated_by = updated_by

            await session.commit()

        # Reload entire cache
        await self.load_all()

        # Audit log
        await self._log_audit("system_setting", None, None, "reset", updated_by)

        # Sync all to config.py
        await self.sync_all_to_settings()

        logger.info(f"All settings reset to defaults by {updated_by}")

    # ── Default value seeding ──

    async def ensure_defaults_seeded(self) -> int:
        """Read YAML configs and insert missing settings with default values.

        Returns the number of newly inserted settings.
        Uses ON CONFLICT DO NOTHING for idempotency.
        """
        config_dir = os.path.join(os.path.dirname(__file__), '..', '..', 'config')
        inserted_count = 0

        for file_group in YAML_TO_DB_MAPPING:
            yaml_path = os.path.join(config_dir, file_group["file"])
            yaml_data = self._load_yaml(yaml_path)
            if not yaml_data:
                logger.warning(f"YAML config file not found or empty: {file_group['file']}")
                continue

            root_key = file_group.get("root_key")
            source_data = yaml_data.get(root_key, {}) if root_key else yaml_data

            if not source_data:
                continue

            for mapping in file_group["mappings"]:
                category = mapping["category"]
                db_key = mapping["db_key"]
                value_type = mapping.get("value_type", "object")
                description = mapping.get("description", "")
                is_nested = mapping.get("is_nested", False)

                # Extract value from YAML
                if is_nested:
                    # Single nested key like "retry", "logging"
                    yaml_section_key = mapping["yaml_keys"][0]
                    value = source_data.get(yaml_section_key, {})
                elif mapping.get("extract_path"):
                    # Extract a sub-path (e.g., volcano.voices)
                    yaml_section_key = mapping["yaml_keys"][0]
                    nested = source_data.get(yaml_section_key, {})
                    value = nested.get(mapping["extract_path"], [])
                else:
                    # Multiple flat keys aggregated into a single object
                    value = {}
                    for k in mapping["yaml_keys"]:
                        if k in source_data:
                            value[k] = source_data[k]

                if not value and value != [] and not mapping.get("scalar"):
                    continue

                # Upsert: insert new rows, update default_value + description on existing rows.
                # This ensures version upgrades propagate new YAML defaults to the DB
                # while preserving user-configured `value`.
                async with async_session_factory() as session:
                    dialect = session.bind.dialect.name if session.bind else "postgresql"

                    if dialect == "sqlite":
                        # SQLite: use simple INSERT OR IGNORE + separate UPDATE for default_value
                        existing = await session.execute(
                            select(SystemSetting).where(
                                SystemSetting.category == category,
                                SystemSetting.key == db_key,
                            )
                        )
                        row = existing.scalar_one_or_none()
                        if row:
                            row.default_value = value
                            row.description = description
                        else:
                            session.add(SystemSetting(
                                category=category,
                                key=db_key,
                                value=value,
                                default_value=value,
                                value_type=value_type,
                                description=description,
                            ))
                            inserted_count += 1
                        await session.commit()
                    else:
                        # PostgreSQL: use efficient upsert
                        from sqlalchemy.dialects.postgresql import insert as pg_insert
                        insert_stmt = pg_insert(SystemSetting).values(
                            category=category,
                            key=db_key,
                            value=value,
                            default_value=value,
                            value_type=value_type,
                            description=description,
                        )
                        upsert_stmt = insert_stmt.on_conflict_do_update(
                            constraint="uq_system_settings_category_key",
                            set_={
                                "default_value": insert_stmt.excluded.default_value,
                                "description": insert_stmt.excluded.description,
                            },
                        )
                        result = await session.execute(upsert_stmt)
                        await session.commit()
                        if result.rowcount and result.rowcount > 0:
                            inserted_count += 1

        logger.info(f"Default settings seeding complete: {inserted_count} new entries inserted")
        return inserted_count

    # ── Settings sync to config.py ──

    async def sync_to_settings_key(self, category: str, key: str, value: Any) -> None:
        """Sync a single setting value back to the global config.py Settings object.

        This enables hot-reload: services that read settings.batch_tts.* etc.
        will get the updated value without restart.
        """
        if category == "web_research":
            from app.services.web_research.safe_http_client import get_safe_http_client
            from app.services.web_research.run_registry import run_registry
            if key == "global_concurrency":
                await get_safe_http_client().limiter.update(value)
            if key == "enabled" and not value:
                await run_registry.close()
            if key in {"browser_enabled", "downloads_enabled"} and not value:
                for run in list(run_registry.runs.values()):
                    for (call_id, action), _ in list(run.idempotency.items()):
                        if ((key == "browser_enabled" and action.startswith("browser"))
                                or (key == "downloads_enabled" and action == "download")):
                            await run_registry.cancel_call(run, call_id, reason="disabled")
                    if key == "browser_enabled" and run_registry.close_browser:
                        await run_registry.close_browser(run)
            return
        try:
            from app.config import settings as app_settings
            self._apply_setting_to_config(app_settings, category, key, value)
        except Exception as e:
            logger.warning(f"Failed to sync setting {category}.{key} to config: {e}")

    async def sync_all_to_settings(self) -> None:
        """Sync all cached settings to the config.py Settings object."""
        try:
            from app.config import settings as app_settings
            for category, keys in self._cache.items():
                for key, value in keys.items():
                    if category == "web_research":
                        await self.sync_to_settings_key(category, key, value)
                    else:
                        self._apply_setting_to_config(app_settings, category, key, value)
            logger.info("All settings synced to config.py Settings object")
        except Exception as e:
            logger.warning(f"Failed to sync all settings to config: {e}")

    def sync_to_settings(self, settings_obj: Any) -> None:
        """Synchronous version: sync all cached settings to the given Settings object.

        Called by downstream agents or during initialization.
        """
        for category, keys in self._cache.items():
            for key, value in keys.items():
                self._apply_setting_to_config(settings_obj, category, key, value)

    def _apply_setting_to_config(self, settings_obj: Any, category: str, key: str, value: Any) -> None:
        """Map a (category, key, value) to the corresponding Settings object attribute."""
        # TTS settings -> settings.batch_tts.*
        if category == "tts":
            if key == "concurrency" and isinstance(value, dict):
                tts = settings_obj.batch_tts
                for attr in ["concurrent_threads", "max_concurrent_threads", "request_timeout", "batch_timeout"]:
                    if attr in value:
                        setattr(tts, attr, value[attr])
            elif key == "retry" and isinstance(value, dict):
                for attr in ["max_attempts", "delay_seconds", "backoff_factor"]:
                    if attr in value:
                        setattr(settings_obj.batch_tts.retry, attr, value[attr])
            elif key == "logging" and isinstance(value, dict):
                for attr in ["enable_detailed_logs", "log_progress_interval", "log_level"]:
                    if attr in value:
                        setattr(settings_obj.batch_tts.logging, attr, value[attr])
            elif key == "limits" and isinstance(value, dict):
                for attr in ["max_segments_per_batch", "max_text_length_per_segment", "max_total_text_length"]:
                    if attr in value:
                        setattr(settings_obj.batch_tts.limits, attr, value[attr])
            # voices: not mapped to Settings object (read directly from cache by TTS service)

        # YouTube settings -> settings.youtube.*
        elif category == "youtube":
            if key == "download" and isinstance(value, dict):
                for attr in ["max_concurrent_downloads", "download_timeout", "max_retries", "retry_delay"]:
                    if attr in value:
                        setattr(settings_obj.youtube.download, attr, value[attr])
            elif key == "upload" and isinstance(value, dict):
                for attr in ["upload_timeout", "max_retries", "retry_delay"]:
                    if attr in value:
                        setattr(settings_obj.youtube.upload, attr, value[attr])
            elif key == "quality" and isinstance(value, dict):
                for attr in ["default_video_quality", "default_audio_quality", "default_format"]:
                    if attr in value:
                        setattr(settings_obj.youtube.quality, attr, value[attr])
            elif key == "file_management" and isinstance(value, dict):
                for attr in ["auto_cleanup", "temp_file_retention_hours", "generate_thumbnail"]:
                    if attr in value:
                        setattr(settings_obj.youtube.file_management, attr, value[attr])
            elif key == "logging" and isinstance(value, dict):
                for attr in ["enable_detailed_logging", "log_download_progress", "progress_log_interval"]:
                    if attr in value:
                        setattr(settings_obj.youtube.logging, attr, value[attr])

        # Upload settings -> settings.upload.*
        elif category == "upload":
            if key == "concurrent_upload" and isinstance(value, dict):
                for attr in ["max_concurrent_uploads", "max_queue_size", "upload_timeout", "enable_queue"]:
                    if attr in value:
                        setattr(settings_obj.upload.concurrent_upload, attr, value[attr])
            elif key == "file_size_limits" and isinstance(value, dict):
                for attr in ["max_video_size_mb", "max_audio_size_mb", "max_image_size_mb"]:
                    if attr in value:
                        setattr(settings_obj.upload.file_size_limits, attr, value[attr])
            elif key == "retry" and isinstance(value, dict):
                for attr in ["max_retries", "retry_delay", "exponential_backoff"]:
                    if attr in value:
                        setattr(settings_obj.upload.retry, attr, value[attr])
            elif key == "thumbnail" and isinstance(value, dict):
                for attr in ["auto_generate_video_thumbnail", "thumbnail_quality", "thumbnail_max_width", "thumbnail_max_height"]:
                    if attr in value:
                        setattr(settings_obj.upload.thumbnail, attr, value[attr])
            elif key == "temp_file_management" and isinstance(value, dict):
                for attr in ["auto_cleanup", "temp_file_retention_hours", "temp_file_directory"]:
                    if attr in value:
                        setattr(settings_obj.upload.temp_file_management, attr, value[attr])
            elif key == "logging" and isinstance(value, dict):
                for attr in ["enable_detailed_logging", "log_upload_progress", "progress_log_interval", "log_upload_statistics"]:
                    if attr in value:
                        setattr(settings_obj.upload.logging, attr, value[attr])

        # Watermark settings -> settings.watermark_removal.*
        elif category == "watermark":
            if key == "removal" and isinstance(value, dict):
                wr = settings_obj.watermark_removal
                for attr in ["concurrent_threads", "max_concurrent_threads", "batch_size", "batch_timeout"]:
                    if attr in value:
                        setattr(wr, attr, value[attr])
            elif key == "logging" and isinstance(value, dict):
                for attr in ["enable_detailed_logs", "log_progress_interval", "log_level", "enable_thread_logging"]:
                    if attr in value:
                        setattr(settings_obj.watermark_removal.logging, attr, value[attr])

        # Video analysis settings are read from YAML config by video_analysis_service directly
        # They don't map to settings.* attributes. Services should read from cache:
        #   system_settings_service.get("video_analysis", "queue_management")
        # No sync needed for video_analysis category.

    # ── Audit logging ──

    async def _log_audit(self, setting_type: str, category: Optional[str], key: Optional[str],
                         action: str, changed_by: str) -> None:
        """Write an audit log entry."""
        try:
            async with async_session_factory() as session:
                log_entry = SettingsAuditLog(
                    setting_type=setting_type,
                    category=category,
                    key=key,
                    action=action,
                    changed_by=changed_by,
                )
                session.add(log_entry)
                await session.commit()
        except Exception as e:
            # Audit logging should never break the main operation
            logger.error(f"Failed to write audit log: {e}")

    # ── Internal helpers ──

    @staticmethod
    def _load_yaml(path: str) -> dict:
        """Load and parse a YAML file. Returns empty dict on failure."""
        try:
            if os.path.exists(path):
                with open(path, 'r', encoding='utf-8') as f:
                    return yaml.safe_load(f) or {}
        except Exception as e:
            logger.warning(f"Failed to load YAML config: {path}: {e}")
        return {}


# Module-level singleton
system_settings_service = SystemSettingsService()
