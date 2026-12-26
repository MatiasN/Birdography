"""The species a user has photographed, for the Species tab and a species' page (plan 0012)."""

import pytest

from tests.conftest import login, make_jpeg, trash_species

LISBON = {"lat": 38.72, "lon": -9.14}


@pytest.fixture
def heron(client):
    return add(client, "Ardea cinerea", "Grey Heron", taxon_order=7803)


@pytest.fixture
def stork(client):
    return add(client, "Ciconia ciconia", "White Stork", taxon_order=7346)


def add(client, scientific, en, **fields):
    return client.post("/species", json={"scientific_name": scientific, "name_en": en, **fields}).json()["id"]


def upload(client, *species, day=None):
    data = make_jpeg()
    form = {"species_ids": [str(i) for i in species]}
    photo = client.post("/photos", files={"file": ("bird.jpg", data, "image/jpeg")}, data=form).json()["id"]
    if day:
        client.patch(f"/photos/{photo}", json={"taken_at_local": f"{day}T08:00:00"})
    return photo


def listed(client, **params):
    return [
        (row["species"]["name_en"], row["photos"], row["cover_photo_id"], row["first_day"], row["last_day"])
        for row in client.get("/photos/species", params=params).json()
    ]


def test_photographed_species_in_taxonomic_order_with_counts_and_days(client, heron, stork):
    add(client, "Upupa epops", "Eurasian Hoopoe")  # never photographed: not listed
    by_hand = add(client, "Avis incognita", "Mystery Bird")  # without a taxonomic order: last
    upload(client, heron, day="2025-03-02")
    newest = upload(client, heron, stork, day="2026-05-14")
    upload(client, heron, day="2024-11-30")
    undated = upload(client, heron)
    mystery = upload(client, by_hand)
    upload(client)

    assert listed(client) == [
        ("White Stork", 1, newest, "2026-05-14", "2026-05-14"),
        ("Grey Heron", 4, newest, "2024-11-30", "2026-05-14"),
        ("Mystery Bird", 1, mystery, None, None),
    ]
    assert undated != newest
    assert client.get("/photos/species").json()[0]["species"]["scientific_name"] == "Ciconia ciconia"


def test_photographed_species_under_filters(client, heron, stork):
    both = upload(client, heron, stork, day="2026-05-14")
    upload(client, stork, day="2026-06-01")
    client.patch(f"/photos/{both}", json=LISBON)

    assert listed(client, species_id=heron) == [
        ("White Stork", 1, both, "2026-05-14", "2026-05-14"),
        ("Grey Heron", 1, both, "2026-05-14", "2026-05-14"),
    ]
    assert [row[:2] for row in listed(client, region="PT")] == [("White Stork", 1), ("Grey Heron", 1)]
    assert [row[:2] for row in listed(client, date_from="2026-06-01")] == [("White Stork", 1)]


def test_only_the_users_visible_photos_and_species_count(client, heron, stork):
    upload(login("other@example.org"), heron)
    client.delete(f"/photos/{upload(client, heron)}")
    upload(client, stork)
    trash_species(stork)
    assert listed(client) == []


def test_regions_of_one_species(client, heron, stork):
    client.patch(f"/photos/{upload(client, heron)}", json=LISBON)
    client.patch(f"/photos/{upload(client, stork)}", json={"lat": 38.88, "lon": -6.97})
    regions = client.get("/photos/regions", params={"species_id": heron}).json()
    assert [(r["region"]["code"], r["photos"]) for r in regions] == [("PT-11", 1)]
