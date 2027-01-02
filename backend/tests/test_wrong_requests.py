"""A request the API can't make sense of is told so with a 4xx; it never ends in a 500."""

import pytest

from tests.conftest import make_jpeg

HUGE = 10**30
NUL = "a\0b"
SPECIES = {"scientific_name": "Ardea cinerea", "name_en": "Grey Heron"}


@pytest.mark.parametrize(
    "changes",
    [
        {"scientific_name": "x" * 201},
        {"name_en": "x" * 201},
        {"name_pt": "x" * 201},
        {"family": "x" * 201},
        {"order_name": "x" * 101},
        {"ebird_code": "x" * 17},
        {"taxon_order": 100_000_000},
        {"taxon_order": 99_999_999.999},  # rounded up by the column
        {"taxon_order": -1},
        {"scientific_name": NUL},
    ],
)
def test_a_species_that_does_not_fit(client, changes):
    assert client.post("/species", json=SPECIES | changes).status_code == 422
    assert client.get("/species").json() == []


@pytest.mark.parametrize("path", ["/photos", "/species"])
@pytest.mark.parametrize("params", [{"limit": -1}, {"limit": 201}, {"offset": -1}, {"offset": HUGE}])
def test_pages_that_do_not_exist(client, path, params):
    assert client.get(path, params=params).status_code == 422


@pytest.mark.parametrize(
    ("path", "params"),
    [
        (f"/photos/{HUGE}", {}),
        (f"/species/{HUGE}", {}),
        (f"/locations/{HUGE}", {}),
        ("/photos", {"species_id": HUGE}),
        ("/photos", {"location_id": HUGE}),
        ("/photos", {"camera_make": NUL}),
        ("/photos", {"region": NUL}),
        ("/species", {"q": NUL}),
        ("/near/regions", {"q": NUL}),
        ("/near/towns", {"q": NUL}),
        ("/checklists/%00", {}),
    ],
)
def test_values_postgresql_refuses(client, caplog, path, params):
    answer = client.get(path, params=params)
    assert answer.status_code in (404, 422), answer.text
    if answer.status_code == 422:
        assert answer.json() == {"detail": "The request has a value that can't be stored or searched for"}
        assert "PostgreSQL refused a value" in caplog.text
    assert client.get("/photos").status_code == 200


def test_a_nul_in_what_is_sent(client, anon):
    assert client.post("/locations", json={"name": NUL, "lat": 0, "lon": 0}).status_code == 422
    assert anon.post("/auth/login", json={"email": NUL, "password": "secret"}).status_code == 422


def test_the_last_day_python_knows(client):
    client.post("/photos", files={"file": ("bird.jpg", make_jpeg(), "image/jpeg")}).raise_for_status()
    assert client.get("/photos", params={"date_to": "9999-12-31"}).json() == []  # it has no date
    assert client.get("/photos", params={"date_from": "0001-01-01"}).json() == []


@pytest.mark.parametrize("email", ["", "me", "me@", "@example.com", "m e@example.com", "a" * 309 + "@example.com"])
def test_registering_needs_an_email(anon, monkeypatch, email):
    from app.config import settings

    monkeypatch.setattr(settings, "allow_registration", True)
    credentials = {"email": email, "password": "a brand new password"}
    assert anon.post("/auth/register", json=credentials).status_code == 422
