"""The photo chosen as the picture of a species (plan 0021)."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import trash
from app.db import engine
from app.models import Photo, SpeciesFavourite
from tests.conftest import login, make_jpeg, trash_species

LISBON = {"lat": 38.72, "lon": -9.14}
MADRID = {"lat": 40.42, "lon": -3.70}


def add(client, scientific, **fields):
    return client.post("/species", json={"scientific_name": scientific, "name_en": scientific, **fields}).json()["id"]


@pytest.fixture
def heron(client):
    return add(client, "Ardea cinerea", taxon_order=7803)


@pytest.fixture
def stork(client):
    return add(client, "Ciconia ciconia", taxon_order=7346)


def upload(client, *species, **changes):
    form = {"species_ids": [str(i) for i in species]}
    photo = client.post("/photos", files={"file": ("bird.jpg", make_jpeg(), "image/jpeg")}, data=form).json()["id"]
    if changes:
        client.patch(f"/photos/{photo}", json=changes).raise_for_status()
    return photo


def star(client, photo, species):
    answer = client.put(f"/photos/{photo}/favourite/{species}")
    assert answer.status_code == 200
    return answer.json()["favourite_of"]


def favourite_of(client, photo):
    return client.get(f"/photos/{photo}").json()["favourite_of"]


def covers(client, **params):
    return {row["species"]["id"]: row["cover_photo_id"] for row in client.get("/photos/species", params=params).json()}


def test_the_favourite_is_the_picture_instead_of_the_newest(client, heron):
    first, second, newest = (upload(client, heron) for _ in range(3))
    assert covers(client) == {heron: newest}

    assert star(client, first, heron) == [heron]
    assert covers(client) == {heron: first}
    assert star(client, second, heron) == [heron]  # the star moves
    assert star(client, second, heron) == [heron]  # again: nothing changes
    assert covers(client) == {heron: second}
    listed = {photo["id"]: photo["favourite_of"] for photo in client.get("/photos").json()}
    assert listed == {first: [], second: [heron], newest: []}


def test_back_to_the_newest(client, heron):
    first, newest = upload(client, heron), upload(client, heron)
    star(client, first, heron)

    other = client.delete(f"/photos/{newest}/favourite/{heron}")  # it isn't the favourite
    assert other.status_code == 200 and other.json()["id"] == newest
    assert covers(client) == {heron: first}

    assert client.delete(f"/photos/{first}/favourite/{heron}").json()["favourite_of"] == []
    assert covers(client) == {heron: newest}


def test_a_photo_of_two_species_has_a_star_for_each(client, heron, stork):
    both = upload(client, stork, heron)
    newest = upload(client, heron, stork)
    assert star(client, both, heron) == [heron]
    assert covers(client) == {heron: both, stork: newest}
    assert star(client, both, stork) == [stork, heron]  # in the order of its species
    assert covers(client) == {heron: both, stork: both}


def test_only_a_species_the_photo_shows(client, heron, stork):
    photo = upload(client, heron)
    assert client.put(f"/photos/{photo}/favourite/{stork}").status_code == 400
    assert client.put(f"/photos/{photo}/favourite/999").status_code == 400
    trash_species(heron)
    assert client.put(f"/photos/{photo}/favourite/{heron}").status_code == 400


def test_each_account_has_its_own(client, anon, heron):
    other = login("other@example.com")
    mine, newest = upload(client, heron), upload(client, heron)
    theirs, their_newest = upload(other, heron), upload(other, heron)
    star(client, mine, heron)
    assert (covers(client), covers(other)) == ({heron: mine}, {heron: their_newest})
    star(other, theirs, heron)
    assert (covers(client), covers(other)) == ({heron: mine}, {heron: theirs})

    for method in ("PUT", "DELETE"):
        assert client.request(method, f"/photos/{theirs}/favourite/{heron}").status_code == 404
        assert anon.request(method, f"/photos/{newest}/favourite/{heron}").status_code == 401
    assert covers(other) == {heron: theirs}


def test_only_among_the_photos_asked_for(client, heron):
    lisbon = upload(client, heron, taken_at_local="2024-05-01T08:00:00", **LISBON)
    upload(client, heron, taken_at_local="2025-05-01T08:00:00", **MADRID)
    madrid = upload(client, heron, taken_at_local="2026-05-01T08:00:00", **MADRID)
    star(client, lisbon, heron)
    assert covers(client) == covers(client, region="PT") == {heron: lisbon}
    assert covers(client, region="ES") == covers(client, date_from="2025-01-01") == {heron: madrid}


def test_it_counts_again_when_the_photo_or_the_species_is_back(client, heron, stork):
    first, newest = upload(client, heron), upload(client, heron)
    star(client, first, heron)

    client.patch(f"/photos/{first}", json={"species_ids": [stork]})
    assert favourite_of(client, first) == []
    assert covers(client) == {heron: newest, stork: first}
    client.patch(f"/photos/{first}", json={"species_ids": [stork, heron]})
    assert favourite_of(client, first) == [heron]
    assert covers(client) == {heron: first, stork: first}

    client.delete(f"/photos/{first}")
    assert covers(client) == {heron: newest}
    with Session(engine) as db:
        db.get(Photo, first).deleted_at = None
        db.commit()
    assert covers(client) == {heron: first, stork: first}


def test_gone_with_the_photo(client, heron):
    first, newest = upload(client, heron), upload(client, heron)
    star(client, first, heron)
    client.delete(f"/photos/{first}")
    with Session(engine) as db:
        trash.purge(db, now=datetime.now(UTC) + timedelta(days=365))
        assert db.scalars(select(SpeciesFavourite)).all() == []
    assert covers(client) == {heron: newest}


def test_merging_a_species_moves_its_favourites(client, heron):
    by_hand = add(client, "Ardea incognita")
    other = login("other@example.com")
    mine, my_heron = upload(client, by_hand), upload(client, heron)
    upload(client, by_hand)
    theirs = upload(other, by_hand)
    upload(other, heron)
    star(client, mine, by_hand)
    star(client, my_heron, heron)
    star(other, theirs, by_hand)

    assert client.post(f"/species/{by_hand}/merge-into/{heron}").status_code == 200
    assert covers(client) == {heron: my_heron}  # had one already
    assert favourite_of(client, mine) == []
    assert covers(other) == {heron: theirs}
    with Session(engine) as db:
        assert set(db.scalars(select(SpeciesFavourite.species_id))) == {heron}
