"""The checklist of a continent, a country or a region of one (plan 0016 step 5). GBIF itself is never called."""

import pytest

from app import usual
from app.sources import SourceError
from tests.conftest import login, make_jpeg

LISBON, MADEIRA, BADAJOZ, KRUGER = (38.72, -9.14), (32.75, -17.0), (38.88, -6.97), (-24, 31.5)


@pytest.fixture
def reports(monkeypatch):
    """What GBIF has for the continent, country or region; those asked are in `reports.asked`."""

    class Reports(dict):
        asked: list = []

    reports = Reports()
    reports.asked = []

    def country(db, code):
        reports.asked.append(code)
        return dict(reports)

    def continent(db, name, countries):
        reports.asked.append((name, countries))
        return dict(reports)

    def region(db, code, name):
        reports.asked.append((code, name))
        return dict(reports)

    monkeypatch.setattr(usual, "country", country)
    monkeypatch.setattr(usual, "continent", continent)
    monkeypatch.setattr(usual, "region", region)
    return reports


def add(client, scientific, order=None):
    body = {"scientific_name": scientific, "name_en": scientific, "taxon_order": order}
    return client.post("/species", json=body).json()["id"]


def upload(client, species, position=LISBON):
    files = {"file": ("bird.jpg", make_jpeg(lat=position[0], lon=position[1]), "image/jpeg")}
    return client.post("/photos", files=files, data={"species_ids": [str(species)]}).json()["id"]


def rows(client, code="PT") -> dict[str, tuple[bool, int]]:
    answer = client.get(f"/checklists/{code}").raise_for_status().json()
    return {row["species"]["scientific_name"]: (row["rare"], row["photos"]) for row in answer["species"]}


@pytest.mark.exiftool
def test_the_species_of_a_country_with_my_photos_taken_there(client, reports):
    blackbird, heron, kite = add(client, "Turdus merula", 3), add(client, "Ardea cinerea", 1), add(client, "Milvus", 2)
    upload(client, heron)
    newest = upload(client, heron, MADEIRA)  # another region of the country
    upload(client, kite, BADAJOZ)  # another country
    upload(login("other@example.com"), blackbird)  # someone else's
    reports.update({"turdus merula": 100, "milvus": 50, "ardea cinerea": 10, "passer domesticus": 9})
    answer = client.get("/checklists/PT").json()
    assert answer["continent"] == "Europe"
    assert answer["region"] == {
        "code": "PT",
        "name": "Portugal",
        "country_code": "PT",
        "country": "Portugal",
        "continent": "Europe",
    }
    assert [row["species"]["id"] for row in answer["species"]] == [heron, kite, blackbird]  # in taxonomic order
    assert [(row["photos"], row["cover_photo_id"]) for row in answer["species"]] == [(2, newest), (0, None), (0, None)]
    assert answer["unlisted"] == 1
    assert reports.asked == ["PT"]


@pytest.mark.exiftool
def test_the_species_of_a_region_with_my_photos_taken_in_it(client, reports):
    heron, kite = add(client, "Ardea cinerea", 1), add(client, "Milvus", 2)
    here = upload(client, heron)
    upload(client, heron, MADEIRA)  # another region of the country
    upload(client, kite, MADEIRA)
    reports.update({"ardea cinerea": 10, "milvus": 5})
    answer = client.get("/checklists/PT-11").json()
    assert (answer["region"]["code"], answer["region"]["name"]) == ("PT-11", "Lisboa")
    assert answer["region"]["country"] == "Portugal"
    assert [(row["photos"], row["cover_photo_id"]) for row in answer["species"]] == [(1, here), (0, None)]
    assert reports.asked == [("PT-11", "Lisboa")]


@pytest.mark.exiftool
def test_the_species_of_a_continent_with_my_photos_taken_on_it(client, reports):
    heron, kite, stork = add(client, "Ardea cinerea", 1), add(client, "Milvus", 2), add(client, "Ciconia", 3)
    upload(client, heron)
    newest = upload(client, heron, BADAJOZ)  # another country of the continent
    upload(client, kite, KRUGER)  # another continent
    upload(client, stork, KRUGER)
    reports.update({"ardea cinerea": 10, "milvus": 5})
    answer = client.get("/checklists/Europe").json()
    assert (answer["continent"], answer["region"]) == ("Europe", None)
    assert [row["species"]["id"] for row in answer["species"]] == [heron, kite]
    assert [(row["photos"], row["cover_photo_id"]) for row in answer["species"]] == [(2, newest), (0, None)]
    ((name, countries),) = reports.asked
    assert name == "Europe" and countries == sorted(countries)
    assert {"PT", "ES"} < set(countries) and "ZA" not in countries


def test_a_continent_with_a_space_in_its_name(client, reports):
    assert client.get("/checklists/North%20America").json()["continent"] == "North America"
    ((_, countries),) = reports.asked
    assert {"CA", "MX", "US"} < set(countries)


def test_rarities_are_marked(client, reports):
    for name in "abcd":
        add(client, name)
    # Few records: less than 1 in 10,000 is rare
    reports.update({"a": 49_990, "b": 5, "c": 4, "d": 1})
    assert rows(client) == {"a": (False, 0), "b": (False, 0), "c": (True, 0), "d": (True, 0)}
    # Many records: only under 500 reports, however small the share
    reports.update({"a": 20_000_000, "b": 500, "c": 499})
    assert rows(client) == {"a": (False, 0), "b": (False, 0), "c": (True, 0), "d": (True, 0)}


def test_a_continent_has_fewer_rarities(client, reports):
    for name in "abcd":
        add(client, name)
    reports.update({"a": 20_000_000, "b": 499, "c": 100, "d": 99})
    assert rows(client, "Europe") == {"a": (False, 0), "b": (False, 0), "c": (False, 0), "d": (True, 0)}
    # Few records: less than 1 in 10,000, as in a country
    reports.update({"a": 49_990, "b": 5, "c": 4, "d": 1})
    assert rows(client, "Europe") == {"a": (False, 0), "b": (False, 0), "c": (True, 0), "d": (True, 0)}


@pytest.mark.exiftool
def test_a_species_photographed_there_but_never_reported_is_added_as_a_rarity(client, reports):
    heron, mine = add(client, "Ardea cinerea", 1), add(client, "Avis mea")
    for species in (mine, heron):
        upload(client, species)
    reports.update({"ardea cinerea": 10})
    assert list(rows(client).items()) == [("Ardea cinerea", (False, 1)), ("Avis mea", (True, 1))]


def test_a_species_in_the_trash_is_left_out(client, reports):
    client.delete(f"/species/{add(client, 'Ardea cinerea')}")
    reports.update({"ardea cinerea": 10})
    answer = client.get("/checklists/PT").json()
    assert (answer["species"], answer["unlisted"]) == ([], 1)


@pytest.mark.parametrize("code", ["PT-99", "ZZ", "pt", "europe", "Atlantis"])
def test_there_is_no_such_place(client, reports, code):
    assert client.get(f"/checklists/{code}").status_code == 404
    assert reports.asked == []


def test_gbif_cannot_answer(client, monkeypatch):
    def country(*_):
        raise SourceError("GBIF can't be reached right now. Try again in a while")

    monkeypatch.setattr(usual, "country", country)
    answer = client.get("/checklists/PT")
    assert answer.status_code == 502 and "can't be reached" in answer.json()["detail"]


def test_finding_a_country_or_region(client):
    def codes(q):
        return [area["code"] for area in client.get("/checklists", params={"q": q}).raise_for_status().json()]

    assert codes("evora") == ["PT-07"]
    portugal = codes("portugal")  # the country, which has no shape of its own, then its regions
    assert portugal[0] == "PT" and len(portugal) > 15 and all(code.startswith("PT-") for code in portugal[1:])
    assert codes("po")[:2] == ["PL", "PT"]  # Poland and Portugal, before Singapore and the regions
    assert codes("faro") == ["FO", "PT-08"]
    assert len(codes("an")) == 30
    assert codes("100%") == []
    assert client.get("/checklists", params={"q": "f"}).status_code == 422


def test_needs_a_login(anon):
    assert anon.get("/checklists", params={"q": "faro"}).status_code == 401
    assert anon.get("/checklists/PT").status_code == 401
