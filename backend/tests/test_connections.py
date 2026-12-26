"""The pool has few database connections: none may be held while something slow happens that doesn't need it."""

import pytest
from fastapi.testclient import TestClient

from app import derivatives
from app.config import settings
from app.db import engine
from app.main import app
from app.sources import ebird, gbif
from tests.conftest import make_jpeg

HERE = {"lat": 38.72, "lon": -9.14}


@pytest.fixture
def held():
    """Notes how many connections are in use each time it is called."""

    class Held(list):
        def __call__(self, *_):
            self.append(engine.pool.checkedout())
            return {}

    return Held()


def upload(client) -> int:
    return client.post("/photos", files={"file": ("bird.jpg", make_jpeg(), "image/jpeg")}).json()["id"]


def test_none_while_a_file_is_sent(client, held):
    async def watched(scope, receive, send):
        async def noting(message):
            held()
            await send(message)

        await app(scope, receive, noting)

    slow = TestClient(watched, cookies=client.cookies)
    assert slow.get(f"/photos/{upload(client)}/file", params={"kind": "original"}).status_code == 200
    assert len(held) >= 2 and set(held) == {0}  # the headers, then the file


def test_none_but_its_own_for_a_background_task(client, held, monkeypatch):
    monkeypatch.setattr(settings, "background_derivatives_mb", 0)
    monkeypatch.setattr(derivatives, "process", held)
    upload(client)
    assert held == [0]


def test_none_while_gbif_answers(client, held, monkeypatch):
    monkeypatch.setattr(gbif, "around", held)
    monkeypatch.setattr(gbif, "country", held)
    assert client.get("/near/likely", params=HERE | {"month": 12}).json() == {"species": [], "unlisted": 0}
    assert client.get("/checklists/PT").json()["region"]["code"] == "PT"
    assert held == [0, 0]


def test_none_while_ebird_answers(client, held, monkeypatch):
    monkeypatch.setattr(settings, "ebird_api_key", "key")
    monkeypatch.setattr(ebird, "recent", held)
    assert client.get("/near", params=HERE).json() == []
    assert held == [0]
