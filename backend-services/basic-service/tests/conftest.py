"""
Test fixtures and configuration for pytest.

Two pre-existing, environment-only blockers stop a bare ``pytest tests/`` from
collecting on a developer box; both are neutralised HERE so the whole suite is
runnable without touching production code:

1. ``app/models/db_models.py`` declares primary keys with PostgreSQL's
   ``postgresql.UUID``. SQLAlchemy cannot render that type on SQLite, so any
   test that runs ``Base.metadata.create_all`` against the in-memory SQLite DB
   raised ``UnsupportedCompilationError``. We register a **dialect-scoped**
   ``@compiles(postgresql.UUID, "sqlite")`` shim that emits ``CHAR(36)`` for the
   SQLite dialect ONLY — PostgreSQL is completely unaffected (it keeps its
   native ``uuid`` rendering). The same idea covers ``postgresql.JSONB`` (→
   ``JSON``) so the ``SystemSetting`` / ``SettingsAuditLog`` tables also create
   on SQLite. This replaces the per-file ``-p uuid_shim`` plugin / per-fixture
   JSONB→JSON metadata mutation the earlier test rounds used.

2. ``app/services/__init__.py`` eagerly imports ``video_composition_service``
   which imports ``cv2``; OpenCV's binary extension is broken on this box
   (recursion error during load). Because importing almost anything under
   ``app.services`` triggers that ``__init__``, even pure-logic modules like
   ``app.services.thumbnail_service`` became unimportable. We install a lightweight
   ``cv2`` stub into ``sys.modules`` — but ONLY if the real ``import cv2`` fails,
   so a healthy install with a working OpenCV is never shadowed.

Both shims are intentionally conservative: they activate only for the SQLite
test dialect / only when the real dependency is broken, so they cannot change
behaviour in production or on a correctly-provisioned CI box.
"""

from __future__ import annotations

import sys
import types

import pytest
import pytest_asyncio


# ---------------------------------------------------------------------------
# Blocker #2 (install FIRST, before anything imports app.services): cv2 stub.
# ---------------------------------------------------------------------------
def _install_cv2_stub_if_broken() -> None:
    """Install a no-op ``cv2`` stub IFF the real OpenCV import fails.

    Guarded: we try the real import first and only fall back to the stub when
    it raises (the broken-binary case on this dev box). On a machine with a
    working OpenCV this is a no-op and the genuine module is used.
    """
    if "cv2" in sys.modules:
        return
    try:  # real import first — never shadow a working OpenCV.
        import cv2  # noqa: F401

        return
    except Exception:
        pass

    stub = types.ModuleType("cv2")
    stub.__dict__["__doc__"] = (
        "Test stub for cv2 — installed by tests/conftest.py because the real "
        "OpenCV binary failed to import in this environment. Only the import "
        "is satisfied; no real image/video ops are provided."
    )

    def _unavailable(*_args, **_kwargs):  # pragma: no cover - defensive
        raise RuntimeError(
            "cv2 is stubbed in the test environment; a test exercised a real "
            "OpenCV operation. Mock the cv2-using code path instead."
        )

    # A few commonly-referenced constants so module-level lookups don't explode.
    stub.__dict__.update(
        {
            "INTER_AREA": 3,
            "INTER_LINEAR": 1,
            "INTER_CUBIC": 2,
            "COLOR_BGR2RGB": 4,
            "COLOR_RGB2BGR": 4,
            "CAP_PROP_FPS": 5,
            "CAP_PROP_FRAME_COUNT": 7,
            "CAP_PROP_FRAME_WIDTH": 3,
            "CAP_PROP_FRAME_HEIGHT": 4,
        }
    )

    # Any attribute access returns the "unavailable" sentinel callable so the
    # stub never silently returns wrong data — it fails loudly if actually used.
    class _StubModule(types.ModuleType):
        def __getattr__(self, name):  # noqa: D401
            return _unavailable

    real_stub = _StubModule("cv2")
    real_stub.__dict__.update(stub.__dict__)
    sys.modules["cv2"] = real_stub


_install_cv2_stub_if_broken()


# ---------------------------------------------------------------------------
# Blocker #1: PostgreSQL UUID / JSONB rendering on SQLite (dialect-scoped).
# ---------------------------------------------------------------------------
def _install_sqlite_pg_type_shims() -> None:
    """Teach SQLAlchemy to render ``postgresql.UUID``/``JSONB`` on SQLite.

    Uses ``@compiles(<type>, "sqlite")`` so ONLY the SQLite dialect compiler is
    affected. On PostgreSQL the native types render exactly as before. Safe to
    call more than once — ``@compiles`` simply re-registers the same handler.
    """
    from sqlalchemy.ext.compiler import compiles
    from sqlalchemy.dialects.postgresql import UUID as PG_UUID
    from sqlalchemy.dialects.postgresql import JSONB as PG_JSONB

    @compiles(PG_UUID, "sqlite")
    def _compile_pg_uuid_sqlite(element, compiler, **kw):  # noqa: ANN001
        # 36-char canonical UUID string storage on SQLite.
        return "CHAR(36)"

    @compiles(PG_JSONB, "sqlite")
    def _compile_pg_jsonb_sqlite(element, compiler, **kw):  # noqa: ANN001
        # JSONB has no SQLite equivalent; store as TEXT-backed JSON.
        return "JSON"


_install_sqlite_pg_type_shims()


# ---------------------------------------------------------------------------
# Existing fixtures (unchanged).
# ---------------------------------------------------------------------------
from sqlalchemy.ext.asyncio import (  # noqa: E402  (after shims on purpose)
    create_async_engine,
    async_sessionmaker,
    AsyncSession,
)
from app.models.db_models import Base  # noqa: E402

# Register the effects tables on Base.metadata. ``effects_db_models`` defines
# ``EffectRenderJob`` / ``EffectDraft`` / ``EffectAsset`` but nothing imported
# the module here, so ``create_all`` never created ``effect_render_jobs`` and
# every test that reached ``delete_project`` failed on
# ``_mark_effects_cancelling`` with "no such table" (pre-existing, verified by
# stashing the changes under test). Imported for the side effect only.
import app.models.effects_db_models  # noqa: E402,F401


TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"


@pytest_asyncio.fixture
async def db_session():
    """Provide a test database session with in-memory SQLite."""
    engine = create_async_engine(TEST_DATABASE_URL, echo=False)

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async with session_factory() as session:
        yield session

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)

    await engine.dispose()


@pytest.fixture
def storage_root(tmp_path):
    """Provide a temporary storage root directory for tests."""
    storage_dir = tmp_path / "test_uploads"
    storage_dir.mkdir()
    return storage_dir


# ---------------------------------------------------------------------------
# Integration credentials isolation (setup-wizard-full-capability-coverage
# §3.2). The resolver's environment layer reads the shared ``settings``
# singleton and the process environment, i.e. the developer's real ``.env``.
# Neutralise exactly the fields the registry knows about, then clear the
# resolver cache. The reader itself is NOT replaced: older tests simulate a
# configured service by patching attributes on the shared ``settings`` object
# AFTER this fixture ran, and that must keep working.
# ---------------------------------------------------------------------------
@pytest.fixture(autouse=True)
def _isolate_integration_credentials(monkeypatch):
    from app import config as config_module
    from app.services.integration_credentials_service import (
        integration_credentials,
    )
    from app.services.integration_registry import REGISTRY, LEGACY_CREDENTIAL_BASELINES

    for ref in LEGACY_CREDENTIAL_BASELINES:
        if ref.settings_attr and hasattr(config_module.settings, ref.settings_attr):
            monkeypatch.setattr(config_module.settings, ref.settings_attr, "")
        if ref.env_var:
            monkeypatch.delenv(ref.env_var, raising=False)

    for spec in REGISTRY:
        for spec_field in spec.fields:
            ref = spec_field.baseline
            if ref is None:
                continue
            if ref.settings_attr and hasattr(config_module.settings, ref.settings_attr):
                empty = [] if spec_field.kind == "secret_list" else ""
                monkeypatch.setattr(config_module.settings, ref.settings_attr, empty)
            if ref.env_var:
                monkeypatch.delenv(ref.env_var, raising=False)
    integration_credentials.reset()
    yield
    integration_credentials.reset()


@pytest_asyncio.fixture
async def integration_db(monkeypatch):
    """In-memory SQLite bound into the credential resolver's session factory."""
    from sqlalchemy.pool import StaticPool

    from app.services import integration_credentials_service as service_module

    engine = create_async_engine(
        TEST_DATABASE_URL,
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    monkeypatch.setattr(service_module, "async_session_factory", factory)
    try:
        yield factory
    finally:
        await engine.dispose()


# ---------------------------------------------------------------------------
# SkillRouter gateway fixtures (docs/plans/skillrouter-capability-gateway)
# ---------------------------------------------------------------------------
@pytest_asyncio.fixture
async def fake_gateway(integration_db):
    """Fake gateway on 127.0.0.1 with the app configured in ROUTER mode against it."""
    from tests.skillrouter_fake import start_gateway
    from app.services.integration_credentials_service import integration_credentials
    from app.services.skillrouter import catalog

    state, server, thread = start_gateway()
    catalog.reset()
    await integration_credentials.save("skillrouter", {
        "mode": "router", "api_key": state.api_key, "base_url": state.base_url,
    })
    try:
        yield state
    finally:
        server.should_exit = True
        thread.join(timeout=5)
        catalog.reset()


@pytest_asyncio.fixture
async def fake_gateway_manual(integration_db):
    """Fake gateway running, app left in its default (manual / unset) mode."""
    from tests.skillrouter_fake import start_gateway

    state, server, thread = start_gateway()
    try:
        yield state
    finally:
        server.should_exit = True
        thread.join(timeout=5)
