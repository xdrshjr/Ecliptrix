"""cached_materials 过期 ready 行启动恢复 / 惰性自愈 / revalidate 接口测试。

设计：docs/plans/cached-materials-stale-ready-recovery/spec.md §7.1。
"""
from __future__ import annotations

import hashlib
import subprocess
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.models.db_models import CachedMaterial
from app.services.material_download_service import MaterialDownloadService


async def _make_service(tmp_path):
    engine = create_async_engine('sqlite+aiosqlite:///' + str(tmp_path / 'cache.db'))
    async with engine.begin() as connection:
        await connection.run_sync(CachedMaterial.__table__.create)
    service = MaterialDownloadService.__new__(MaterialDownloadService)
    service.cache_dir = tmp_path / 'cached_materials'
    service.cache_dir.mkdir(parents=True, exist_ok=True)
    service._session_factory = async_sessionmaker(engine, expire_on_commit=False)
    # Run the coroutine directly on the test loop (no dedicated background loop).
    service._dispatch = lambda coro: coro
    return service, engine


async def _add_row(service, **over):
    defaults = dict(
        source='pexels', source_id='1',
        source_url='https://videos.pexels.com/v.mp4',
        status='ready', local_path=str(service.cache_dir / 'pexels' / 'missing.mp4'),
        ref_count=1,
    )
    defaults.update(over)
    row = CachedMaterial(**defaults)
    async with service._session_factory() as session:
        session.add(row)
        await session.commit()
        await session.refresh(row)
    return row


async def _row_status(service, row_id):
    async with service._session_factory() as session:
        row = await session.get(CachedMaterial, row_id)
        return row.status, row.error_message


def _write_file(service, relative):
    path = service.cache_dir / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b'x' * 32)
    return str(path)


# --------------------------------------------------------------------- startup


@pytest.mark.asyncio
async def test_startup_marks_all_sources_missing_ready_rows_failed(tmp_path):
    service, engine = await _make_service(tmp_path)
    try:
        sources = ['pexels', 'freesound', 'web', 'workspace', 'url']
        rows = []
        for source in sources:
            rows.append(await _add_row(
                service, source=source, source_id=f'{source}-1',
                local_path=str(service.cache_dir / source / 'gone.mp4')))
        repaired = await service._recover_cached_materials()
        assert sum(repaired.values()) == 5
        for row, source in zip(rows, sources):
            status, message = await _row_status(service, row.id)
            assert status == 'failed', source
            assert message == 'cached_file_missing'
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_startup_reports_counts_by_source(tmp_path):
    service, engine = await _make_service(tmp_path)
    try:
        await _add_row(service, source='pexels', source_id='p1',
                       local_path=str(service.cache_dir / 'pexels' / 'a.mp4'))
        await _add_row(service, source='pexels', source_id='p2',
                       local_path=str(service.cache_dir / 'pexels' / 'b.mp4'))
        await _add_row(service, source='web', source_id='w1',
                       local_path=str(service.cache_dir / 'web' / 'c.png'))
        repaired = await service._recover_cached_materials()
        assert repaired == {'pexels': 2, 'web': 1}
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_startup_keeps_existing_ready_rows_and_ignores_other_statuses(tmp_path):
    service, engine = await _make_service(tmp_path)
    try:
        healthy_path = _write_file(service, 'pexels/healthy.mp4')
        healthy = await _add_row(service, source='pexels', source_id='ok',
                                 local_path=healthy_path)
        pending = await _add_row(service, source='pexels', source_id='pend',
                                 status='pending',
                                 local_path=str(service.cache_dir / 'pexels' / 'x.mp4'))
        downloading = await _add_row(service, source='pexels', source_id='dl',
                                     status='downloading',
                                     local_path=str(service.cache_dir / 'pexels' / 'y.mp4'))
        failed = await _add_row(service, source='pexels', source_id='bad',
                                status='failed', error_message='boom',
                                local_path=str(service.cache_dir / 'pexels' / 'z.mp4'))
        repaired = await service._recover_cached_materials()
        assert repaired == {}
        assert (await _row_status(service, healthy.id)) == ('ready', None)
        assert (await _row_status(service, pending.id)) == ('pending', None)
        assert (await _row_status(service, downloading.id)) == ('downloading', None)
        assert (await _row_status(service, failed.id)) == ('failed', 'boom')
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_startup_runs_without_web_directory(tmp_path):
    service, engine = await _make_service(tmp_path)
    try:
        assert not (service.cache_dir / 'web').exists()
        row = await _add_row(service, source='pexels', source_id='p1',
                             local_path=str(service.cache_dir / 'pexels' / 'gone.mp4'))
        repaired = await service.recover_cached_materials_async()
        assert repaired == {'pexels': 1}
        assert (await _row_status(service, row.id))[0] == 'failed'
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_startup_is_idempotent(tmp_path):
    service, engine = await _make_service(tmp_path)
    try:
        await _add_row(service, source='pexels', source_id='p1',
                       local_path=str(service.cache_dir / 'pexels' / 'gone.mp4'))
        first = await service._recover_cached_materials()
        second = await service._recover_cached_materials()
        assert first == {'pexels': 1}
        assert second == {}
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_local_path_directory_is_treated_missing(tmp_path):
    service, engine = await _make_service(tmp_path)
    try:
        directory = tmp_path / 'not_a_file'
        directory.mkdir()
        row = await _add_row(service, source='pexels', source_id='dir1',
                             local_path=str(directory))
        repaired = await service._recover_cached_materials()
        assert repaired == {'pexels': 1}
        assert (await _row_status(service, row.id)) == ('failed', 'cached_file_missing')
    finally:
        await engine.dispose()


# ---------------------------------------------------------------------- lookup


@pytest.mark.asyncio
async def test_lookup_heals_stale_ready_row_and_returns_failed(tmp_path):
    service, engine = await _make_service(tmp_path)
    try:
        row = await _add_row(service, source='pexels', source_id='stale',
                             local_path=str(service.cache_dir / 'pexels' / 'gone.mp4'))
        found = await service._lookup_impl(source='pexels', source_id='stale')
        assert found is not None
        assert found.status == 'failed'
        assert found.error_message == 'cached_file_missing'
        assert service.local_url_for(found) is None
        assert (await _row_status(service, row.id)) == ('failed', 'cached_file_missing')

        # url fallback path heals too
        url = 'https://videos.pexels.com/by-url.mp4'
        url_row = await _add_row(service, source='pexels', source_id='by-url',
                                 source_url=url,
                                 local_path=str(service.cache_dir / 'pexels' / 'gone2.mp4'))
        found_url = await service._lookup_impl(url=url)
        assert found_url is not None and found_url.status == 'failed'
        assert (await _row_status(service, url_row.id))[0] == 'failed'
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_lookup_does_not_touch_healthy_ready_row(tmp_path):
    service, engine = await _make_service(tmp_path)
    try:
        path = _write_file(service, 'pexels/ok.mp4')
        row = await _add_row(service, source='pexels', source_id='ok', local_path=path)
        found = await service._lookup_impl(source='pexels', source_id='ok')
        assert found is not None and found.status == 'ready'
        assert found.error_message is None
        assert (await _row_status(service, row.id)) == ('ready', None)
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_enqueue_after_heal_reschedules_download(tmp_path):
    service, engine = await _make_service(tmp_path)
    try:
        await _add_row(service, source='pexels', source_id='stale',
                       local_path=str(service.cache_dir / 'pexels' / 'gone.mp4'))
        await service._lookup_impl(source='pexels', source_id='stale')
        submitted = []
        service._submit = lambda material_id: submitted.append(material_id)
        result = await service._enqueue_impl(
            'pexels', 'stale', 'https://videos.pexels.com/v.mp4')
        assert result['status'] == 'pending'
        assert submitted == [result['material_id']]
    finally:
        await engine.dispose()


# ------------------------------------------------------------------ revalidate


def _client_app():
    from app.routers import material_router
    app = FastAPI()
    app.include_router(material_router.router, prefix='/api')
    return app, material_router


@pytest.fixture
def stub_service():
    from unittest.mock import AsyncMock, MagicMock
    svc = MagicMock()
    svc.revalidate_async = AsyncMock()
    return svc


@pytest.mark.asyncio
async def test_revalidate_route_returns_per_item_status(tmp_path, monkeypatch):
    service, engine = await _make_service(tmp_path)
    try:
        from app.routers import material_router
        healthy_path = _write_file(service, 'pexels/1.mp4')
        await _add_row(service, source='pexels', source_id='1', local_path=healthy_path,
                       source_url='https://videos.pexels.com/1.mp4')
        await _add_row(service, source='pexels', source_id='2',
                       local_path=str(service.cache_dir / 'pexels' / 'missing.mp4'),
                       source_url='https://videos.pexels.com/2.mp4')
        await _add_row(service, source='pexels', source_id='3', status='pending',
                       source_url='https://videos.pexels.com/3.mp4')
        monkeypatch.setattr(material_router, 'get_material_download_service',
                            lambda: service)
        app, _ = _client_app()
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                     base_url='http://test') as client:
            res = await client.post('/api/material/revalidate', json={'items': [
                {'source': 'pexels', 'source_id': '1'},
                {'source': 'pexels', 'source_id': '2'},
                {'source': 'pexels', 'source_id': '3'},
                {'url': 'https://nope.example/x.mp4'},
            ]})
        assert res.status_code == 200
        body = res.json()
        assert body['success'] is True
        items = body['items']
        assert [item['index'] for item in items] == [0, 1, 2, 3]
        assert items[0]['status'] == 'ready'
        assert items[0]['local_url'] == (
            '/api/storage/files/cached_materials/pexels/1.mp4')
        assert items[1]['status'] == 'failed'
        assert items[1]['error_message'] == 'cached_file_missing'
        assert items[1]['local_url'] is None
        assert items[1]['remote_url'] == 'https://videos.pexels.com/2.mp4'
        assert items[2]['status'] == 'pending'
        assert items[2]['remote_url'] == 'https://videos.pexels.com/3.mp4'
        assert items[3]['status'] == 'missing'
        assert items[3]['remote_url'] is None
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_revalidate_empty_400_and_over_cap_422(tmp_path, monkeypatch):
    service, engine = await _make_service(tmp_path)
    try:
        from app.routers import material_router
        monkeypatch.setattr(material_router, 'get_material_download_service',
                            lambda: service)
        app, _ = _client_app()
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                     base_url='http://test') as client:
            empty = await client.post('/api/material/revalidate', json={'items': []})
            assert empty.status_code == 400
            assert empty.json()['detail'] == 'items must be a non-empty list'
            over = await client.post('/api/material/revalidate', json={
                'items': [{'source': 'pexels', 'source_id': str(i)}
                          for i in range(201)]})
            assert over.status_code == 422
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_revalidate_item_without_any_key_422(tmp_path, monkeypatch):
    service, engine = await _make_service(tmp_path)
    try:
        from app.routers import material_router
        monkeypatch.setattr(material_router, 'get_material_download_service',
                            lambda: service)
        app, _ = _client_app()
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                     base_url='http://test') as client:
            res = await client.post('/api/material/revalidate', json={'items': [{}]})
            assert res.status_code == 422
            blank = await client.post('/api/material/revalidate', json={
                'items': [{'source': ' ', 'source_id': '', 'url': '', 'cache_url': ''}]})
            assert blank.status_code == 422
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_revalidate_heals_database_row(tmp_path, monkeypatch):
    service, engine = await _make_service(tmp_path)
    try:
        from app.routers import material_router
        row = await _add_row(service, source='freesound', source_id='77',
                             local_path=str(service.cache_dir / 'freesound' / 'gone.mp3'),
                             source_url='https://freesound.org/77.mp3')
        monkeypatch.setattr(material_router, 'get_material_download_service',
                            lambda: service)
        app, _ = _client_app()
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                     base_url='http://test') as client:
            res = await client.post('/api/material/revalidate', json={
                'items': [{'source': 'freesound', 'source_id': '77'}]})
        assert res.status_code == 200
        assert res.json()['items'][0]['status'] == 'failed'
        status, message = await _row_status(service, row.id)
        assert status == 'failed' and message == 'cached_file_missing'
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_revalidate_matches_by_cache_url_for_web_source(tmp_path, monkeypatch):
    service, engine = await _make_service(tmp_path)
    try:
        from app.routers import material_router
        digest = 'a' * 24
        source_id = 'web-' + digest
        file_name = source_id + '.png'
        row = await _add_row(
            service, source='web', source_id=source_id,
            source_url='https://example.com/a.png',
            local_path=str(service.cache_dir / 'web' / file_name))
        cache_url = f'/api/storage/files/cached_materials/web/{file_name}'
        assert service._resolve_cache_url_to_disk(cache_url) is None
        monkeypatch.setattr(material_router, 'get_material_download_service',
                            lambda: service)
        app, _ = _client_app()
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                     base_url='http://test') as client:
            res = await client.post('/api/material/revalidate', json={
                'items': [{'cache_url': cache_url}]})
        assert res.status_code == 200
        item = res.json()['items'][0]
        assert item['status'] == 'failed'
        assert item['error_message'] == 'cached_file_missing'
        assert item['remote_url'] == 'https://example.com/a.png'
        assert (await _row_status(service, row.id))[0] == 'failed'
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_revalidate_cache_url_string_fallback_when_file_gone(tmp_path, monkeypatch):
    service, engine = await _make_service(tmp_path)
    try:
        from app.routers import material_router
        digest = hashlib.sha256(b'ctx').hexdigest()[:24]
        source_id = 'web-' + digest
        file_name = source_id + '.mp4'
        await _add_row(
            service, source='web', source_id=source_id,
            source_url='https://example.com/b.mp4',
            local_path=str(service.cache_dir / 'web' / file_name))
        cache_url = f'/api/storage/files/cached_materials/web/{file_name}'
        assert service._resolve_cache_url_to_disk(cache_url) is None
        monkeypatch.setattr(material_router, 'get_material_download_service',
                            lambda: service)
        app, _ = _client_app()
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                     base_url='http://test') as client:
            res = await client.post('/api/material/revalidate', json={
                'items': [{
                    'source': 'web',
                    'source_id': 'provenance-uuid-not-in-db',
                    'url': '/api/storage/files/cached_materials/web/other.png',
                    'cache_url': cache_url,
                }]})
        assert res.status_code == 200
        item = res.json()['items'][0]
        assert item['status'] == 'failed'
        assert item['remote_url'] == 'https://example.com/b.mp4'
    finally:
        await engine.dispose()


def test_main_lifespan_wires_recovery():
    root = Path(__file__).resolve().parents[1]
    main_path = root / 'app' / 'main.py'
    source = main_path.read_text(encoding='utf-8')
    call = 'await recover_cached_materials_on_startup()'
    assert call in source
    call_line = next(i for i, line in enumerate(source.splitlines())
                     if call in line)
    # Outside the optional web-research try block (which opens later in lifespan).
    research_marker = next(i for i, line in enumerate(source.splitlines())
                           if 'research_reaper: asyncio.Task | None = None' in line)
    assert call_line < research_marker
    assert 'def recover_cached_materials_on_startup' in (
        root / 'app' / 'services' / 'material_download_service.py'
    ).read_text(encoding='utf-8')

    repo = root.parents[1]
    relative = main_path.relative_to(repo).as_posix()
    done = subprocess.run(['git', 'show', f'HEAD:{relative}'], cwd=repo,
                          capture_output=True)
    if done.returncode != 0:
        pytest.skip('git HEAD 不可用')
    baseline = len(done.stdout.decode('utf-8').splitlines())
    current = len(source.splitlines())
    assert current - baseline <= 2
