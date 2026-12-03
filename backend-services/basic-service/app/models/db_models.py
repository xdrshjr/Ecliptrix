"""
SQLAlchemy ORM models for database tables.

The ``users`` / ``login_history`` tables were dropped from this module by the
`desktop-only-refactor`: the desktop build has one local owner and no login.
The TABLES are deliberately NOT dropped from existing databases — ``create_all``
only creates, so a legacy install keeps them as inert rows. See
``database._claim_ownership_for_local_owner``.
"""

import uuid
from sqlalchemy import BigInteger, Column, String, DateTime, Text, JSON, Float, Integer, ForeignKey, UniqueConstraint, Index, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import DeclarativeBase, relationship

from app.constants import LOCAL_OWNER_ID


class Base(DeclarativeBase):
    pass


class ModelProvider(Base):
    """Model provider credentials (migrated from SQLite model_settings.db)."""
    __tablename__ = "model_providers"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(100), unique=True, nullable=False, index=True)
    provider_type = Column(String(50), nullable=False)  # 'deepseek', 'openai', 'anthropic', etc.
    api_url = Column(String(500), nullable=False)
    api_key = Column(Text, nullable=False)
    api_format = Column(String(20), default="auto", server_default="auto")  # 'auto' | 'openai' | 'anthropic'
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # Relationship to assignments
    assignments = relationship("ModelAssignment", back_populates="provider", cascade="all, delete-orphan")


class ModelAssignment(Base):
    """Feature-to-model mapping (migrated from SQLite model_settings.db)."""
    __tablename__ = "model_assignments"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    function_type = Column(String(30), unique=True, nullable=False, index=True)  # 'chat', 'fast', 'video_cut', 'vision', 'coding'
    provider_id = Column(UUID(as_uuid=True), ForeignKey("model_providers.id", ondelete="CASCADE"), nullable=False)
    model_name = Column(String(200), nullable=False)
    temperature = Column(Float, default=0.7)
    max_tokens = Column(Integer, default=128000)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # Relationship to provider
    provider = relationship("ModelProvider", back_populates="assignments")


class SystemSetting(Base):
    """Unified system settings storage (replaces YAML config files for runtime configurability)."""
    __tablename__ = "system_settings"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    category = Column(String(50), nullable=False, index=True)  # 'tts', 'youtube', 'upload', 'watermark', 'video_analysis'
    key = Column(String(100), nullable=False)
    value = Column(JSON, nullable=False)  # Actual configuration value (renders as jsonb on PostgreSQL, json on SQLite)
    default_value = Column(JSON, nullable=False)  # Factory default from YAML
    value_type = Column(String(30), default="object")  # 'number', 'boolean', 'string', 'object', 'array'
    description = Column(String(500), nullable=True)  # Human-readable description
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    updated_by = Column(String(50), nullable=True)  # Username of last modifier

    __table_args__ = (
        UniqueConstraint("category", "key", name="uq_system_settings_category_key"),
    )


class CachedMaterial(Base):
    """
    Persistent cache of downloaded remote video/material assets.

    Status lifecycle: pending -> downloading -> ready (or failed).
    The (source, source_id) pair is the canonical dedup key; source_url is also
    indexed so export-time lookups by URL stay O(1).

    ref_count is incremented on every ingest enqueue (including dedup hits) and
    is intended for future LRU/TTL cleanup — no current code path decrements it.
    """
    __tablename__ = "cached_materials"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    source = Column(String(32), nullable=False, index=True)  # 'pexels', 'unsplash', 'youtube', 'url', ...
    source_id = Column(String(128), nullable=False, index=True)  # e.g. pexels video id
    source_url = Column(Text, nullable=False, index=True)
    local_path = Column(String(1024), nullable=True)
    file_size = Column(Integer, nullable=True)
    duration = Column(Float, nullable=True)
    width = Column(Integer, nullable=True)
    height = Column(Integer, nullable=True)
    status = Column(String(20), nullable=False, default="pending", index=True)
    error_message = Column(Text, nullable=True)
    ref_count = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # Media-proxy hot-cache fields (spec 05). Populated by media_proxy_service
    # when a remote asset streams through /api/media/proxy.
    proxy_status = Column(String(16), nullable=False, default="absent")
    proxy_bytes_cached = Column(BigInteger, nullable=False, default=0)
    proxy_last_updated = Column(DateTime(timezone=True), nullable=True)

    # Preview-proxy fields (spec 06 / phase-3 spec §6.1). Populated by
    # preview_proxy_service when FFmpeg transcodes a low-bitrate ladder for
    # heavy assets (4K / HEVC / >8 Mbps H.264).
    preview_proxy_status = Column(String(16), nullable=False, default="absent")
    preview_proxy_profile = Column(String(32), nullable=True)
    preview_proxy_local_url = Column(String(1024), nullable=True)
    preview_proxy_progress = Column(Integer, nullable=False, default=0)
    preview_proxy_bytes = Column(BigInteger, nullable=True)
    preview_proxy_duration_sec = Column(Float, nullable=True)
    preview_proxy_last_error = Column(Text, nullable=True)
    preview_proxy_transcoded_at = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint("source", "source_id", name="uq_cached_materials_source_id"),
    )


class VideoProjectCategory(Base):
    """User-owned category for grouping video projects.

    Categories are flat (no parent_id) for v1. Each category belongs to a
    single user and is used to organise the user's video editing projects.
    """
    __tablename__ = "video_project_categories"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    # Local-owner tag. The user system was removed in `desktop-only-refactor`;
    # this column is kept (not dropped) so databases written by older builds
    # keep working — startup re-tags legacy rows, see
    # `database._claim_ownership_for_local_owner`.
    user_id = Column(
        String(36), nullable=False, index=True, default=LOCAL_OWNER_ID
    )
    name = Column(String(100), nullable=False)
    color = Column(String(20), nullable=True)  # Optional hex color tag
    sort_order = Column(Integer, nullable=False, default=0, server_default="0")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        Index("ix_video_project_categories_user_sort", "user_id", "sort_order"),
    )


class VideoProject(Base):
    """A persisted video editing project owned by a user.

    The full ``VideoEditingTaskContent`` payload is stored as JSON in
    ``project_data``. List endpoints return a projection that excludes this
    column (it can be megabytes per row when materials are present).

    ``last_opened_at`` is touched whenever the user opens the project so the
    default 'recent' sort surfaces the most recently used projects first.
    """
    __tablename__ = "video_projects"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    # Local-owner tag. The user system was removed in `desktop-only-refactor`;
    # this column is kept (not dropped) so databases written by older builds
    # keep working — startup re-tags legacy rows, see
    # `database._claim_ownership_for_local_owner`.
    user_id = Column(
        String(36), nullable=False, index=True, default=LOCAL_OWNER_ID
    )
    category_id = Column(UUID(as_uuid=True), nullable=True, index=True)
    name = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    cover_url = Column(String(1000), nullable=True)
    project_data = Column(JSON, nullable=True)  # Full VideoEditingTaskContent
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    last_opened_at = Column(DateTime(timezone=True), nullable=True)
    # 非空 = 已软删除（审计 #13）。"删除"只置这一列，行与 project_data 保留，
    # 撤销才能连脚本一起恢复；purge_expired_trash 到期后走硬删除的同一级联。
    deleted_at = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index("ix_video_projects_user_updated", "user_id", "updated_at"),
        Index("ix_video_projects_user_category", "user_id", "category_id"),
        Index("ix_video_projects_user_lastopened", "user_id", "last_opened_at"),
        Index("ix_video_projects_user_deleted", "user_id", "deleted_at"),
    )


class StoryboardPackOwnership(Base):
    """Ownership edge binding a storyboard pack (filesystem) to a project + user.

    Source of truth for "which project owns this pack". The on-disk
    metadata.json carries a denormalized copy for backups/migration, but
    visibility on list/get/delete is decided exclusively by this table.
    Legacy packs without a row here are invisible to the per-project list.

    No DB-level FK to ``video_projects`` — pack_ids may outlive their project
    row briefly during cascade deletes (pack ids collected inside the txn,
    storage cleanup deferred to after-commit).
    """
    __tablename__ = "storyboard_packs"

    pack_id = Column(String(64), primary_key=True)
    project_id = Column(String(36), nullable=False)
    # Local-owner tag. The user system was removed in `desktop-only-refactor`;
    # this column is kept (not dropped) so databases written by older builds
    # keep working — startup re-tags legacy rows, see
    # `database._claim_ownership_for_local_owner`.
    user_id = Column(
        String(36), nullable=False, default=LOCAL_OWNER_ID
    )
    pack_type = Column(String(32), nullable=False, default="storyboard", server_default="storyboard")
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        Index(
            "ix_storyboard_packs_project_created",
            "project_id",
            "created_at",
        ),
        Index(
            "ix_storyboard_packs_user_project",
            "user_id",
            "project_id",
        ),
    )


class ProjectCover(Base):
    """Authoring state for a per-project video cover (thumbnail).

    One row per project (``project_id`` is unique). The full ``CoverConfig``
    JSON shape — text layers, decorations — is stored in ``cover_config``.
    The most recently rendered PNG is uploaded separately and its URL is
    written back into ``video_projects.cover_url`` (with a ``?v=<unix>``
    cache-busting suffix).

    No DB-level FK to ``video_projects`` — ownership and cascade-delete are
    enforced at the service layer (mirrors ``StoryboardPackOwnership``).
    """
    __tablename__ = "project_covers"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), nullable=False, unique=True, index=True)
    # Local-owner tag. The user system was removed in `desktop-only-refactor`;
    # this column is kept (not dropped) so databases written by older builds
    # keep working — startup re-tags legacy rows, see
    # `database._claim_ownership_for_local_owner`.
    user_id = Column(
        String(36), nullable=False, index=True, default=LOCAL_OWNER_ID
    )
    template_id = Column(String(50), nullable=False)
    cover_config = Column(JSON, nullable=False)
    image_source = Column(String(20), nullable=False)
    frame_virtual_time_ms = Column(Integer, nullable=True)
    uploaded_image_url = Column(String(1000), nullable=True)
    aspect_ratio = Column(String(20), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        Index("ix_project_covers_user_updated", "user_id", "updated_at"),
    )


class ProjectCoverDocument(Base):
    __tablename__ = "project_cover_documents"
    project_id = Column(UUID(as_uuid=True), ForeignKey("video_projects.id"), primary_key=True)
    user_id = Column(String(36), nullable=False, default=LOCAL_OWNER_ID)
    version = Column(Integer, nullable=False)
    document = Column(JSON, nullable=False)
    legacy_import = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class ProjectCoverAsset(Base):
    __tablename__ = "project_cover_assets"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("video_projects.id"), nullable=False, index=True)
    user_id = Column(String(36), nullable=False, default=LOCAL_OWNER_ID)
    kind = Column(String(16), nullable=False)
    relative_path = Column(String(1000), nullable=False)
    sha256 = Column(String(64), nullable=False)
    width = Column(Integer, nullable=False)
    height = Column(Integer, nullable=False)
    byte_size = Column(Integer, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class ProjectCoverRevision(Base):
    __tablename__ = "project_cover_revisions"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("video_projects.id"), nullable=False, index=True)
    user_id = Column(String(36), nullable=False, default=LOCAL_OWNER_ID)
    request_id = Column(String(160), nullable=False)
    document = Column(JSON, nullable=False)
    document_hash = Column(String(64), nullable=False)
    import_source = Column(JSON, nullable=True)
    asset_id = Column(UUID(as_uuid=True), ForeignKey("project_cover_assets.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (UniqueConstraint("project_id", "request_id"),)


class ProjectCoverJob(Base):
    __tablename__ = "project_cover_jobs"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("video_projects.id"), nullable=False, index=True)
    user_id = Column(String(36), nullable=False, default=LOCAL_OWNER_ID)
    request_id = Column(String(160), nullable=False)
    input_hash = Column(String(64), nullable=True)
    base_version = Column(Integer, nullable=True)
    request_json = Column(JSON, nullable=True)
    status = Column(String(20), nullable=False)
    phase = Column(String(30), nullable=False, default="queued")
    result_asset_ids = Column(JSON, nullable=False, default=list)
    warnings = Column(JSON, nullable=False, default=list)
    error_code = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    __table_args__ = (UniqueConstraint("project_id", "request_id"),)


class IntegrationCredential(Base):
    """App-level credentials for external services (TTS, ASR, ARK, libraries).

    One row per integration; ``fields`` maps field name -> value (secret_list
    fields hold a JSON array). Global like ``model_providers``: no user_id.
    Plain text on purpose, same protection level as ``model_providers.api_key``
    (userData is OS-protected); encryption is a tracked follow-up.
    """
    __tablename__ = "integration_credentials"

    integration_id = Column(String(40), primary_key=True)
    fields = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class SettingsAuditLog(Base):
    """Audit trail for settings changes."""
    __tablename__ = "settings_audit_log"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    setting_type = Column(String(30), nullable=False)  # 'model_provider', 'model_assignment', 'system_setting'
    category = Column(String(50), nullable=True)  # Maps to system_setting category or provider/assignment context
    key = Column(String(100), nullable=True)  # Specific key or provider name
    action = Column(String(20), nullable=False)  # 'create', 'update', 'delete', 'reset'
    changed_by = Column(String(50), nullable=True)  # Username
    changed_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        Index("ix_settings_audit_log_changed_at", "changed_at"),
    )
