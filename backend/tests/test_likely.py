"""The species usually found around a position (plan 0016 step 3). GBIF itself is never called."""

import pytest

from app import usual
from app.sources import SourceError
from tests.conftest import login, make_jpeg

HERE = {"lat": 38.72, "lon": -9.14, "month": 12}


@pytest.fixture
def reports(monkeypatch):
    """What GBIF has for the area; the areas asked are in `reports.asked`."""

    class Reports(dict):
        asked: list = []

    reports = Reports()
    reports.asked = []

    def around(db, *area):
        reports.asked.append(area)
        return dict(reports)

    monkeypatch.setattr(usual, "around", around)
    return reports


def add(client, scientific, en=None):
    return client.post("/species", json={"scientific_name": scientific, "name_en": en or scientific}).json()["id"]


def upload(client, species):
    files = {"file": ("bird.jpg", make_jpeg(), "image/jpeg")}
    return client.post("/photos", files=files, data={"species_ids": [str(species)]}).json()["id"]


def test_the_usual_species_with_my_photos_of_them(client, reports):
    blackbird, heron = add(client, "Turdus merula", "Common Blackbird"), add(client, "Ardea cinerea", "Grey Heron")
    upload(client, heron)
    newest = upload(client, heron)
    upload(login("other@example.com"), blackbird)  # someone else's
    reports.update({"turdus merula": 100, "ardea cinerea": 10})
    answer = client.get("/near/likely", params=HERE).json()
    assert answer["unlisted"] == 0
    first, second = answer["species"]
    assert (first["species"]["name_en"], first["photos"], first["cover_photo_id"]) == ("Common Blackbird", 0, None)
    assert (second["species"]["id"], second["photos"], second["cover_photo_id"]) == (heron, 2, newest)
    assert reports.asked == [(38.72, -9.14, 25, 12)]


def test_how_likely_compared_with_the_most_reported(client, reports):
    counts = {"a": 1000, "b": 250, "c": 249, "d": 50, "e": 49, "f": 10, "g": 9, "h": 1}
    for name in counts:
        add(client, name.upper())
    reports.update(counts)
    levels = [row["likely"] for row in client.get("/near/likely", params=HERE).json()["species"]]
    assert levels == [
        "very_likely",
        "very_likely",
        "likely",
        "likely",
        "possible",
        "possible",
        "rare",
        "rare",
    ]


@pytest.mark.parametrize(("most", "levels"), [(19, [None, None]), (20, ["very_likely", "likely"])])
def test_few_reports_say_nothing_of_how_likely(client, reports, most, levels):
    add(client, "A")
    add(client, "B")
    reports.update({"a": most, "b": 2})
    answer = client.get("/near/likely", params=HERE).json()["species"]
    assert [row["species"]["scientific_name"] for row in answer] == ["A", "B"]  # still the most reported first
    assert [row["likely"] for row in answer] == levels


def test_species_missing_from_the_list_are_counted(client, reports):
    heron, stork = add(client, "Ardea cinerea"), add(client, "Ciconia ciconia")
    client.delete(f"/species/{stork}")
    reports.update({"turdus merula": 100, "ardea cinerea": 10, "ciconia ciconia": 5})
    answer = client.get("/near/likely", params=HERE).json()
    assert [(row["species"]["id"], row["likely"]) for row in answer["species"]] == [(heron, "likely")]
    assert answer["unlisted"] == 2


def test_nothing_reported_there(client, reports):
    assert client.get("/near/likely", params=HERE).json() == {"species": [], "unlisted": 0}


def test_gbif_cannot_answer(client, monkeypatch):
    def around(*_):
        raise SourceError("GBIF can't be reached right now. Try again in a while")

    monkeypatch.setattr(usual, "around", around)
    answer = client.get("/near/likely", params=HERE)
    assert answer.status_code == 502 and "can't be reached" in answer.json()["detail"]


@pytest.mark.parametrize("wrong", [{"month": 0}, {"month": 13}, {"radius": 51}, {"lat": 91}, {"lon": 181}])
def test_values_out_of_range(client, reports, wrong):
    assert client.get("/near/likely", params=HERE | wrong).status_code == 422
    assert reports.asked == []


def test_needs_a_login(anon):
    assert anon.get("/near/likely", params=HERE).status_code == 401
