"""中文/英文显示名搜索、库名命中、分页与 descriptor 形状。"""

import hashlib
import json
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI

from app.models.effects_models import EffectError
from app.routers import effects_router
from app.services.effects import catalog

ROOT = Path(__file__).resolve().parents[3]
CATALOG_SRC = ROOT / "src/lib/effects/catalog.json"
CATALOG_COPY = Path(__file__).resolve().parents[1] / "app/services/effects/catalog.generated.json"


def _client_app():
    app = FastAPI()
    app.include_router(effects_router.router, prefix="/api")
    app.add_exception_handler(EffectError, effects_router.effect_error_handler)
    return app


@pytest.fixture
def app():
    return _client_app()


async def _get_ids(app, **params):
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                 base_url="http://test") as client:
        response = await client.get("/api/effects/templates", params=params)
        return response


@pytest.mark.asyncio
async def test_chinese_template_queries_hit_display_names(app):
    response = await _get_ids(app, query="标题", page_size=50)
    assert response.status_code == 200
    ids = [item["id"] for item in response.json()["data"]["items"]]
    assert sorted(ids) == ["title-mask", "title-rise"]

    response = await _get_ids(app, query="相册", page_size=50)
    assert response.status_code == 200
    ids = [item["id"] for item in response.json()["data"]["items"]]
    assert sorted(ids) == ["slides-crossfade", "slides-stack"]

    for query in ["quiet", "Quiet rise"]:
        response = await _get_ids(app, query=query, page_size=50)
        assert response.status_code == 200
        ids = [item["id"] for item in response.json()["data"]["items"]]
        assert "title-rise" in ids

    response = await _get_ids(app, query="title", page_size=50)
    assert response.status_code == 200
    ids = [item["id"] for item in response.json()["data"]["items"]]
    assert sorted(ids) == ["title-mask", "title-rise"]


@pytest.mark.asyncio
async def test_library_display_name_and_intersection_with_library_filter(app):
    response = await _get_ids(app, query="Lower thirds", page_size=50)
    assert response.status_code == 200
    ids = [item["id"] for item in response.json()["data"]["items"]]
    assert "lower-clean" in ids and "lower-block" in ids

    response = await _get_ids(app, query="标题", library_id="typewriter")
    assert response.status_code == 200
    assert response.json()["data"]["items"] == []


@pytest.mark.asyncio
async def test_descriptor_carries_display_names_without_parameter_schema(app):
    response = await _get_ids(app, query="轻盈升起")
    assert response.status_code == 200
    items = response.json()["data"]["items"]
    assert len(items) == 1
    item = items[0]
    assert item["id"] == "title-rise"
    assert item["display_names"] == {"en": "Quiet rise", "zh-CN": "轻盈升起"}
    assert "parameter_schema" not in item
    assert "defaults" not in item
    assert item["library_id"] == "titles"
    assert item["name_key"] == "effects.templates.title-rise"

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                 base_url="http://test") as client:
        detail = await client.get("/api/effects/templates/title-rise")
    assert detail.status_code == 200
    data = detail.json()["data"]
    assert data["display_names"] == {"en": "Quiet rise", "zh-CN": "轻盈升起"}
    assert "parameter_schema" in data
    assert "defaults" in data


@pytest.mark.asyncio
async def test_empty_whitespace_query_pages_all_24(app):
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                 base_url="http://test") as client:
        for params in ({}, {"query": ""}, {"query": "   "}):
            first = await client.get("/api/effects/templates", params=params)
            assert first.status_code == 200
            page = first.json()["data"]
            assert len(page["items"]) == 12
            assert page["next_cursor"]
            second = await client.get("/api/effects/templates",
                                      params={**params, "cursor": page["next_cursor"]})
            assert second.status_code == 200
            second_page = second.json()["data"]
            assert len(second_page["items"]) == 12
            assert second_page["next_cursor"] is None
            ids = [item["id"] for item in page["items"] + second_page["items"]]
            assert len(set(ids)) == 24


@pytest.mark.asyncio
async def test_query_and_page_size_validation(app):
    response = await _get_ids(app, query="标" * 81)
    assert response.status_code == 400
    assert response.json()["error_code"] == "EFFECT_INVALID_ARGUMENT"
    for value in (0, 51):
        response = await _get_ids(app, page_size=value)
        assert response.status_code == 400
        assert response.json()["error_code"] == "EFFECT_INVALID_ARGUMENT"


@pytest.mark.asyncio
async def test_etag_304_and_libraries_display_names(app):
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                 base_url="http://test") as client:
        first = await client.get("/api/effects/templates")
        assert first.status_code == 200
        assert first.headers.get("etag")
        cached = await client.get("/api/effects/templates",
                                  headers={"If-None-Match": first.headers["etag"]})
        assert cached.status_code == 304 and cached.content == b""
        libraries = await client.get("/api/effects/libraries")
    assert libraries.status_code == 200
    data = libraries.json()["data"]
    assert len(data) == 12
    for item in data:
        assert set(item["display_names"]) == {"en", "zh-CN"}
        assert item["display_names"]["en"] and item["display_names"]["zh-CN"]


def test_catalog_copy_is_byte_identical_and_display_names_complete():
    source = CATALOG_SRC.read_bytes()
    copy = CATALOG_COPY.read_bytes()
    assert source == copy
    assert catalog.CATALOG_HASH == hashlib.sha256(source).hexdigest()
    data = json.loads(source)
    for entry in data["templates"] + data["libraries"]:
        names = entry["displayNames"]
        assert set(names) == {"en", "zh-CN"}
        assert names["en"] and names["zh-CN"]
        assert len(names["en"]) <= 128 and len(names["zh-CN"]) <= 128
        assert names["en"] != names["zh-CN"]


def test_search_text_and_fold_units():
    assert "图片相册" in catalog.search_text(catalog.TEMPLATES["slides-crossfade"])
    assert catalog._fold(" 标题 ") == "标题"
    assert catalog._fold("Quiet  RISE") == "quiet  rise"
    assert catalog.TEMPLATES["title-rise"]["displayNames"]["zh-CN"] in \
        catalog.search_text(catalog.TEMPLATES["title-rise"])
    assert catalog.descriptor(catalog.TEMPLATES["title-rise"])["display_names"] == \
        {"en": "Quiet rise", "zh-CN": "轻盈升起"}
