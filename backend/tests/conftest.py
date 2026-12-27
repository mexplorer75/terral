import pytest
from fastapi.testclient import TestClient

from terral import db
from terral.app import app


@pytest.fixture
def api(tmp_path, monkeypatch):
    monkeypatch.setenv("TERRAL_DATA_DIR", str(tmp_path))
    db.engine.cache_clear()
    with TestClient(app) as c:
        yield c
    db.engine().dispose()
    db.engine.cache_clear()
