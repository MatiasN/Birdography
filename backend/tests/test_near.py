"""The Near me tab's API: recent eBird sightings around a position (plan 0015). eBird itself is never called."""

import io
import json
import logging
import urllib.error
from urllib.parse import parse_qs, urlsplit

import pytest

from app.config import settings
from app.sources import ebird
from tests.conftest import login, make_jpeg

FARO = {"lat": 37.0194, "lon": -7.9304}


def report(code, scientific, name, **changes):
    """A sighting as eBird's API documents it."""
    return {
        "speciesCode": code,
        "comName": name,
        "sciName": scientific,
        "locId": "L1024482",
        "locName": "Ludo",
        "obsDt": "2026-12-20 08:30",
        "howMany": 3,
        "lat": 37.03,
        "lng": -7.98,
        "obsValid": True,
        "obsReviewed": False,
        "locationPrivate": False,
        "subId": "S1",
    } | changes


HERON = report("graher1", "Ardea cinerea", "Grey Heron")
SWAMPHEN = report(
    "purswa1", "Porphyrio porphyrio", "Western Swamphen", lat=37.02, lng=-7.94, howMany=None, obsDt="2026-12-24"
)


@pytest.fixture
def api(monkeypatch):
    """eBird, answering with `api.rows` or raising `api.error`; the requests it got are in `api.requests`."""

    class Api:
        rows: object = [HERON, SWAMPHEN]
        spots = {}  # by species code, for the question about one species
        error = None
        requests = []

        def open(self, request, timeout):
            self.requests.append(request)
            if self.error:
                raise self.error
            code = urlsplit(request.full_url).path.partition("/recent/")[2]
            return io.BytesIO(json.dumps(self.spots[code] if code else self.rows).encode())

    api = Api()
    api.requests = []
    monkeypatch.setattr(settings, "ebird_api_key", "secret-key")
    monkeypatch.setattr("urllib.request.urlopen", api.open)
    ebird.cache.clear()
    yield api
    ebird.cache.clear()


def add(client, scientific, en, pt=None):
    body = {"scientific_name": scientific, "name_en": en, "name_pt": pt}
    return client.post("/species", json=body).json()["id"]


def upload(client, species):
    files = {"file": ("bird.jpg", make_jpeg(), "image/jpeg")}
    return client.post("/photos", files=files, data={"species_ids": [str(species)]}).json()["id"]


def test_sightings_nearest_first_marked_with_the_users_photos(client, api):
    heron = add(client, "Ardea cinerea", "Grey Heron", "Garça-real")
    upload(client, heron)
    newest = upload(client, heron)
    upload(login("other@example.org"), add(client, "Porphyrio porphyrio", "Western Swamphen"))

    swamphen, seen = client.get("/near", params=FARO).json()
    assert seen == {
        "species": {
            "id": heron,
            "scientific_name": "Ardea cinerea",
            "name_en": "Grey Heron",
            "name_pt": "Garça-real",
        },
        "photos": 2,
        "cover_photo_id": newest,
        "seen_on": "2026-12-20",
        "count": 3,
        "lat": 37.03,
        "lon": -7.98,
        "distance_km": 4.6,
        "hotspot": "Ludo",
        "hotspot_id": "L1024482",
    }
    assert (swamphen["photos"], swamphen["cover_photo_id"]) == (0, None)  # another account's photo doesn't count
    assert (swamphen["seen_on"], swamphen["count"], swamphen["distance_km"]) == ("2026-12-24", None, 0.9)


def test_what_ebird_is_asked(client, api):
    client.get("/near", params=FARO | {"radius": 10, "days": 7}).raise_for_status()
    (request,) = api.requests
    url = urlsplit(request.full_url)
    assert f"{url.scheme}://{url.netloc}{url.path}" == "https://api.ebird.org/v2/data/obs/geo/recent"
    assert parse_qs(url.query) == {
        "lat": ["37.02"],  # no closer than a kilometre
        "lng": ["-7.93"],
        "dist": ["10"],
        "back": ["7"],
        "cat": ["species"],
        "sppLocale": ["en_UK"],
    }
    assert request.unredirected_hdrs == {"X-ebirdapitoken": "secret-key"}
    assert "secret-key" not in request.full_url


def test_a_species_missing_from_the_list_keeps_ebirds_names(client, api):
    trashed = add(client, "Ardea cinerea", "Heron")
    client.delete(f"/species/{trashed}")
    species = {row["species"]["scientific_name"]: row["species"] for row in client.get("/near", params=FARO).json()}
    assert species["Ardea cinerea"] == {
        "id": None,
        "scientific_name": "Ardea cinerea",
        "name_en": "Grey Heron",
        "name_pt": None,
    }


def test_species_ebird_names_differently_are_found_under_the_lists_name(client, api):
    wren = add(client, "Nannus troglodytes", "Eurasian Wren", "Carriça")
    crow = add(client, "Corvus corone", "Carrion Crow", "Gralha-preta")
    photo = upload(client, wren)
    api.rows = [
        report("winwre4", "Troglodytes troglodytes", "Eurasian Wren"),
        report("hoocro1", "Corvus cornix", "Hooded Crow", obsDt="2026-12-24", locName="Quinta"),
        report("carcro1", "Corvus corone", "Carrion Crow", obsDt="2026-12-20"),  # one species in the list
    ]
    seen = {row["species"]["id"]: row for row in client.get("/near", params=FARO).json()}
    assert set(seen) == {wren, crow}
    assert (seen[wren]["species"]["scientific_name"], seen[wren]["cover_photo_id"]) == ("Nannus troglodytes", photo)
    assert (seen[crow]["species"]["name_en"], seen[crow]["hotspot"]) == ("Carrion Crow", "Quinta")  # the latest


def test_a_private_spot_is_not_named(client, api):
    api.rows = [HERON | {"locationPrivate": True, "locName": "12 Rua das Flores, Faro"}]
    (row,) = client.get("/near", params=FARO).json()
    assert (row["hotspot"], row["hotspot_id"]) == (None, None)


def test_a_species_reported_twice_counts_once(client, api):
    api.rows = [HERON, HERON | {"locName": "Elsewhere", "obsDt": "2026-12-11 10:00"}]
    (row,) = client.get("/near", params=FARO).json()
    assert row["hotspot"] == "Ludo"


def test_answers_are_kept_and_shared_nearby(client, api):
    client.get("/near", params=FARO)
    client.get("/near", params={"lat": 37.0201, "lon": -7.9299})  # 90 m away
    assert len(api.requests) == 1
    client.get("/near", params=FARO | {"days": 7})
    assert len(api.requests) == 2


def nearest(client, species, **changes):
    return client.get("/near/nearest", params=FARO | {"species_id": species} | changes)


def test_the_nearest_spot_of_a_species(client, api):
    heron = add(client, "Ardea cinerea", "Grey Heron")
    photo = upload(client, heron)
    close = HERON | {"locId": "L2", "locName": "Quinta", "lat": 37.02, "lng": -7.94, "obsDt": "2026-12-15"}
    api.spots = {"graher1": [HERON, close | {"locId": "L3", "locName": "Old", "obsDt": "2026-12-14"}, close]}
    seen = nearest(client, heron, radius=10, days=7).json()
    assert (seen["hotspot"], seen["seen_on"], seen["distance_km"]) == ("Quinta", "2026-12-15", 0.9)  # as near: newer
    assert (seen["species"]["id"], seen["cover_photo_id"]) == (heron, photo)

    url = urlsplit(api.requests[-1].full_url)
    assert url.path == "/v2/data/obs/geo/recent/graher1"
    query = {"lat": ["37.02"], "lng": ["-7.93"], "dist": ["10"], "back": ["7"], "sppLocale": ["en_UK"]}
    assert parse_qs(url.query) == query
    assert api.requests[-1].unredirected_hdrs == {"X-ebirdapitoken": "secret-key"}
    nearest(client, heron, radius=10, days=7)
    assert len(api.requests) == 2  # the species around, and the spots of this one; both kept


def test_the_nearest_spot_of_two_ebird_species_that_are_one_in_the_list(client, api):
    crow = add(client, "Corvus corone", "Carrion Crow")
    hooded = report("hoocro1", "Corvus cornix", "Hooded Crow", obsDt="2026-12-24")
    carrion = report("carcro1", "Corvus corone", "Carrion Crow", locName="Quinta", lat=37.02, lng=-7.94)
    api.rows = [hooded, carrion]
    api.spots = {"hoocro1": [hooded], "carcro1": [carrion]}
    assert nearest(client, crow).json()["hotspot"] == "Quinta"


def test_a_species_nobody_reported_has_no_nearest_spot(client, api):
    hoopoe = add(client, "Upupa epops", "Eurasian Hoopoe")
    assert nearest(client, hoopoe).json() is None
    assert len(api.requests) == 1  # nothing to ask about it


def test_when_there_is_no_nearest_spot_to_tell(client, anon, api, monkeypatch):
    heron = add(client, "Ardea cinerea", "Grey Heron")
    assert nearest(client, heron + 1).status_code == 404
    assert nearest(client, heron, radius=51).status_code == 422
    assert nearest(anon, heron).status_code == 401
    api.error = TimeoutError()
    assert nearest(client, heron).status_code == 502
    monkeypatch.setattr(settings, "ebird_api_key", "")
    assert nearest(client, heron).status_code == 503


def test_the_cache_forgets_old_answers_and_then_the_oldest():
    now = [100.0]
    cache = ebird.Cache(seconds=60, size=2, clock=lambda: now[0])
    cache.put(("a",), [])
    assert cache.get(("a",)) == []  # an empty answer is an answer
    assert cache.get(("b",)) is None
    now[0] = 160
    assert cache.get(("a",)) is None
    for key in "bcb":
        cache.put((key,), [])
    cache.put(("d",), [])
    assert [cache.get((key,)) for key in "bcd"] == [[], None, []]


def test_without_a_key_there_are_no_live_sightings_and_ebird_is_never_asked(client, api, monkeypatch):
    assert client.get("/near/sources").json() == {"live": True}
    monkeypatch.setattr(settings, "ebird_api_key", "")
    assert client.get("/near/sources").json() == {"live": False}
    response = client.get("/near", params=FARO)
    assert response.status_code == 503
    assert response.json() == {"detail": "This server has no source of live sightings"}
    assert api.requests == []


@pytest.mark.parametrize(
    ("error", "says"),
    [
        (urllib.error.HTTPError(ebird.RECENT, 403, "Forbidden", {}, None), "refused this server's key"),
        (urllib.error.HTTPError(ebird.RECENT, 500, "Oops", {}, None), "answered with an error (500)"),
        (urllib.error.URLError("no route"), "can't be reached"),
        (TimeoutError(), "can't be reached"),
        (ConnectionResetError(), "can't be reached"),
    ],
)
def test_when_ebird_fails(client, api, caplog, error, says):
    api.error = error
    with caplog.at_level(logging.DEBUG):
        response = client.get("/near", params=FARO)
    assert response.status_code == 502
    assert says in response.json()["detail"]
    assert "secret-key" not in response.text + caplog.text
    api.error = None
    assert client.get("/near", params=FARO).status_code == 200  # a failure isn't kept


@pytest.mark.parametrize("rows", [[{"speciesCode": "graher1"}], {"errors": []}, [HERON | {"obsDt": "soon"}]])
def test_an_answer_that_makes_no_sense(client, api, rows):
    api.rows = rows
    response = client.get("/near", params=FARO)
    assert response.status_code == 502
    assert "doesn't understand" in response.json()["detail"]


@pytest.mark.parametrize("params", [{"radius": 51}, {"radius": 0}, {"days": 31}, {"lat": 91}, {"lon": "x"}])
def test_limits(client, api, params):
    assert client.get("/near", params=FARO | params).status_code == 422


def test_needs_a_login(anon, api):
    assert anon.get("/near", params=FARO).status_code == 401
    assert anon.get("/near/sources").status_code == 401
    assert anon.get("/near/regions", params={"q": "faro"}).status_code == 401
    assert anon.get("/near/towns", params={"q": "faro"}).status_code == 401


def names(client, q):
    return [(r["region"]["name"], r["region"]["country"]) for r in client.get("/near/regions", params={"q": q}).json()]


def test_finding_a_region_to_look_around(client):
    assert names(client, "evora") == [("Évora", "Portugal")]
    assert ("Castilla-La Mancha", "Spain") in names(client, "castilla la")
    far = [name.startswith("Far") for name, _ in names(client, "far")]
    assert far == sorted(far, reverse=True) and not all(far)  # names that start with it first
    assert names(client, "faro")[:2] == [("Faro", "Portugal"), ("Faroe Islands", "Faroe Islands")]
    portugal = names(client, "portugal")  # every region of a country
    assert len(portugal) == 20 and {country for _, country in portugal} == {"Portugal"}
    assert names(client, "100%") == names(client, "a_e") == names(client, "a\\b") == []
    assert client.get("/near/regions", params={"q": "f"}).status_code == 422

    (faro,) = [r for r in client.get("/near/regions", params={"q": "faro"}).json() if r["region"]["code"] == "PT-08"]
    assert 36.9 < faro["lat"] < 37.6 and -9.1 < faro["lon"] < -7.3
