"""Photos grouped into the places where they were taken (plan 0013)."""

import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app import cli, places, trash
from app.db import engine
from app.models import Location, Photo
from tests.conftest import login, make_jpeg

SALREU = (40.735, -8.585)  # marshes near Estarreja
SALREU_FAR_HIDE = (40.741, -8.590)  # about 800 m on
MURTOSA = (40.735, -8.640)  # 4.6 km west


def upload(client, position=None, day=None, species=()):
    form = {"species_ids": [str(i) for i in species]}
    photo = client.post("/photos", files={"file": ("bird.jpg", make_jpeg(), "image/jpeg")}, data=form).json()
    if day:
        client.patch(f"/photos/{photo['id']}", json={"taken_at_local": f"{day}T08:00:00"})
    return move(client, photo["id"], position) if position else photo


def move(client, photo_id, position):
    lat, lon = position
    return client.patch(f"/photos/{photo_id}", json={"lat": lat, "lon": lon}).json()


def listed(client, **params):
    return client.get("/photos/locations", params=params).json()


def run(monkeypatch, *args):
    monkeypatch.setattr(sys, "argv", ["cli", *args])
    cli.main()


@pytest.mark.exiftool
def test_uploads_from_one_spot_share_a_place(client):
    def send(lat, lon):
        data = make_jpeg(lat=lat, lon=lon)
        return client.post("/photos", files={"file": ("bird.jpg", data, "image/jpeg")}).json()

    first, second, elsewhere = send(40, -8), send(40, -8), send(41, -8)
    assert first["location"] == {"id": first["location_id"], "name": None}
    assert second["location_id"] == first["location_id"]
    assert elsewhere["location_id"] != first["location_id"]


def test_a_photo_joins_the_nearest_place_within_a_kilometre_or_starts_one(client):
    first = upload(client, SALREU)
    assert upload(client, SALREU_FAR_HIDE)["location_id"] == first["location_id"]
    assert upload(client, MURTOSA)["location_id"] != first["location_id"]
    assert upload(client)["location"] is None

    # The place stays where its first photo put it, and knows its region.
    place = client.get(f"/locations/{first['location_id']}").json()
    assert (place["lat"], place["lon"], place["name"]) == (*SALREU, None)
    assert place["region"]["code"] == "PT-01"
    # Another account has places of its own.
    assert upload(login("other@example.org"), SALREU)["location_id"] != first["location_id"]


def test_two_uploads_at_once_from_a_new_spot_start_one_place(client):
    ids = [upload(client)["id"] for _ in range(6)]
    with ThreadPoolExecutor(6) as pool:
        moved = list(pool.map(lambda photo_id: move(client, photo_id, SALREU), ids))
    assert len({photo["location_id"] for photo in moved}) == 1


def test_a_moved_photo_changes_place_and_an_empty_unnamed_one_goes(client):
    photo = upload(client, SALREU)
    moved = move(client, photo["id"], MURTOSA)
    assert moved["location_id"] != photo["location_id"]
    assert [p["id"] for p in client.get("/locations").json()] == [moved["location_id"]]

    client.patch(f"/locations/{moved['location_id']}", json={"name": " Murtosa "})
    assert move(client, photo["id"], (None, None))["location"] is None  # back to the camera's, which has none
    assert [p["name"] for p in client.get("/locations").json()] == ["Murtosa"]  # named: kept without photos
    assert move(client, photo["id"], MURTOSA)["location"]["name"] == "Murtosa"


def test_a_place_with_a_trashed_photo_is_not_empty(client):
    photo, other = upload(client, SALREU), upload(client, SALREU)
    client.delete(f"/photos/{other['id']}")
    move(client, photo["id"], MURTOSA)
    assert len(client.get("/locations").json()) == 2
    assert [p["location"]["id"] for p in listed(client)] != [photo["location_id"]]
    assert len(listed(client)) == 1


def test_a_place_chosen_by_hand_stays(client):
    photo, there = upload(client, SALREU), upload(client, MURTOSA)
    body = {"location_id": there["location_id"]}
    chosen = client.patch(f"/photos/{photo['id']}", json=body).json()
    assert chosen["location_id"] == there["location_id"]
    assert client.get(f"/locations/{photo['location_id']}").status_code == 404  # empty and unnamed: gone
    assert client.patch(f"/photos/{photo['id']}", json=body).json()["location_id"] == there["location_id"]
    assert move(client, photo["id"], (38.72, -9.14))["location_id"] == there["location_id"]
    out = client.patch(f"/photos/{photo['id']}", json={"location_id": None}).json()
    assert out["location"] is None


def test_naming_a_place(client):
    place = upload(client, SALREU)["location_id"]
    assert client.patch(f"/locations/{place}", json={"name": "BioRia, Salreu"}).json()["name"] == "BioRia, Salreu"
    assert client.get("/photos").json()[0]["location"] == {"id": place, "name": "BioRia, Salreu"}
    for name in ("", "   ", "x" * 201, None):
        assert client.patch(f"/locations/{place}", json={"name": name}).status_code == 422
    assert login("other@example.org").patch(f"/locations/{place}", json={"name": "Mine"}).status_code == 404


def test_naming_the_place_of_a_spot_picked_on_the_map(client):
    def pick(photo, position, name):
        body = {"lat": position[0], "lon": position[1], "place_name": name}
        return client.patch(f"/photos/{photo['id']}", json=body).json()["location"]

    photo, other = upload(client), upload(client)
    salreu = pick(photo, SALREU, "  Salreu ")
    assert salreu["name"] == "Salreu"
    assert pick(other, SALREU_FAR_HIDE, "Far hide") == salreu  # within a kilometre: it has a name already

    unnamed = upload(client, MURTOSA)["location"]
    assert pick(other, MURTOSA, None) == unnamed
    assert pick(other, MURTOSA, "Murtosa") == {"id": unnamed["id"], "name": "Murtosa"}


def test_a_spot_and_its_name_sent_with_the_upload(client):
    def send(expected=201, **form):
        response = client.post("/photos", files={"file": ("bird.jpg", make_jpeg(), "image/jpeg")}, data=form)
        assert response.status_code == expected
        return response.json()

    lat, lon = SALREU
    unnamed = send(lat=lat, lon=lon)
    assert (unnamed["lat"], unnamed["lon"], unnamed["point_manual"]) == (*map(pytest.approx, SALREU), True)
    assert unnamed["region"]["code"] == "PT-01"
    assert unnamed["location"]["name"] is None

    named = send(lat=lat, lon=lon, place_name=" Salreu ")
    assert named["location"] == {"id": unnamed["location_id"], "name": "Salreu"}
    far_hide = send(lat=SALREU_FAR_HIDE[0], lon=SALREU_FAR_HIDE[1], place_name="Far hide")
    assert far_hide["location"] == named["location"]  # within a kilometre: it has a name already
    assert send()["location"] is None

    for form in (
        {"lat": lat},
        {"lon": lon},
        {"lat": 91, "lon": lon},
        {"lat": lat, "lon": 181},
        {"lat": "nan", "lon": lon},
        {"place_name": "Salreu"},
        {"lat": lat, "lon": lon, "place_name": " "},
        {"lat": lat, "lon": lon, "place_name": "x" * 201},
    ):
        send(422, **form)
    assert client.get("/photos/summary").json()["photos"] == 4  # nothing refused was stored


@pytest.mark.exiftool
def test_a_spot_sent_with_the_upload_replaces_the_cameras(client):
    data = make_jpeg(taken_at="2026:05:14 07:32:10", lat=SALREU[0], lon=SALREU[1])
    new_york = {"lat": 40.7, "lon": -74.0}
    photo = client.post("/photos", files={"file": ("bird.jpg", data, "image/jpeg")}, data=new_york).json()
    assert (photo["lon"], photo["point_manual"]) == (pytest.approx(-74.0), True)
    assert photo["taken_offset_minutes"] == -240  # the time zone follows the spot
    assert [place["location"]["id"] for place in listed(client)] == [photo["location_id"]]  # none where the GPS was

    back = client.patch(f"/photos/{photo['id']}", json={"lat": None, "lon": None}).json()
    assert (back["lon"], back["point_manual"]) == (pytest.approx(SALREU[1]), False)
    assert back["taken_offset_minutes"] == 60


def test_a_named_spot_takes_a_merged_photo_out_of_its_place(client):
    photo, other = upload(client, SALREU), upload(client, MURTOSA)
    client.post(f"/locations/{photo['location_id']}/merge-into/{other['location_id']}")
    lisbon = {"lat": 38.72, "lon": -9.14}
    assert client.patch(f"/photos/{photo['id']}", json=lisbon).json()["location_id"] == other["location_id"]
    named = client.patch(f"/photos/{photo['id']}", json=lisbon | {"place_name": "Lisbon"}).json()
    assert named["location_id"] != other["location_id"]
    assert named["location"]["name"] == "Lisbon"


@pytest.mark.parametrize(
    "body",
    [
        {"place_name": "Salreu"},
        {"place_name": "Salreu", "lat": None, "lon": None},
        {"place_name": "Salreu", "lat": 40.7, "lon": -8.6, "location_id": None},
        {"place_name": " ", "lat": 40.7, "lon": -8.6},
        {"place_name": "x" * 201, "lat": 40.7, "lon": -8.6},
    ],
)
def test_a_place_name_needs_a_spot(client, body):
    photo = upload(client, SALREU)
    assert client.patch(f"/photos/{photo['id']}", json=body).status_code == 422
    assert client.get(f"/photos/{photo['id']}").json() == photo


def test_merging_two_places(client):
    photo, other = upload(client, SALREU), upload(client, MURTOSA)
    source, target = photo["location_id"], other["location_id"]
    client.patch(f"/locations/{target}", json={"name": "Ria de Aveiro"})

    assert client.post(f"/locations/{source}/merge-into/{source}").status_code == 400
    assert client.post(f"/locations/{source}/merge-into/999").status_code == 404
    assert login("other@example.org").post(f"/locations/{source}/merge-into/{target}").status_code == 404
    assert client.post(f"/locations/{source}/merge-into/{target}").json()["name"] == "Ria de Aveiro"

    assert client.get(f"/locations/{source}").status_code == 404
    assert listed(client)[0]["photos"] == 2
    assert move(client, photo["id"], SALREU)["location_id"] == target  # merged photos stay merged


def test_places_with_their_photos_species_and_days(client):
    heron, stork = (
        client.post("/species", json={"scientific_name": name, "name_en": name}).json()["id"]
        for name in ("Ardea cinerea", "Ciconia ciconia")
    )
    upload(client, SALREU, "2026-03-01", [heron, stork])
    newest = upload(client, SALREU_FAR_HIDE, "2026-05-14", [heron])
    murtosa = upload(client, MURTOSA, "2025-12-24")
    undated = upload(client, (38.72, -9.14))
    upload(client)  # no position, no place

    rows = [(r["photos"], r["species"], r["cover_photo_id"], r["first_day"], r["last_day"]) for r in listed(client)]
    assert rows == [
        (2, 2, newest["id"], "2026-03-01", "2026-05-14"),
        (1, 0, murtosa["id"], "2025-12-24", "2025-12-24"),
        (1, 0, undated["id"], None, None),
    ]
    assert listed(client)[0]["location"]["region"]["name"] == "Aveiro"

    assert [r["photos"] for r in listed(client, species_id=stork)] == [1]
    assert len(listed(client, region="PT-11")) == 1
    client.delete(f"/species/{stork}")
    assert listed(client)[0]["species"] == 1


def test_photos_of_a_place(client):
    here = [upload(client, SALREU)["id"], upload(client, SALREU_FAR_HIDE)["id"]]
    upload(client, MURTOSA)
    place = client.get(f"/photos/{here[0]}").json()["location_id"]
    params = {"location_id": place}
    assert sorted(p["id"] for p in client.get("/photos", params=params).json()) == here
    assert client.get("/photos/summary", params=params).json()["photos"] == 2


def test_a_trashed_place_takes_no_photos(client):
    first = upload(client, SALREU)
    client.delete(f"/locations/{first['location_id']}")
    assert client.get(f"/photos/{first['id']}").json()["location"] is None
    assert upload(client, SALREU)["location_id"] != first["location_id"]
    assert len(listed(client)) == 1


def test_purge_removes_unnamed_places_left_without_photos(client):
    photo, named = upload(client, SALREU), upload(client, MURTOSA)
    kept = upload(client, (38.72, -9.14))
    client.patch(f"/locations/{named['location_id']}", json={"name": "Murtosa"})
    for gone in (photo, named):
        client.delete(f"/photos/{gone['id']}")
    with Session(engine) as db:
        assert trash.purge(db, retention=timedelta(0))["locations"] == 1
        left = db.scalars(select(Location.id).order_by(Location.id)).all()
    assert left == sorted([named["location_id"], kept["location_id"]])


def test_group_photos_command_for_photos_from_before(client, monkeypatch, capsys):
    ids = [upload(client, p)["id"] for p in (SALREU, SALREU_FAR_HIDE, MURTOSA)]
    out = upload(client, SALREU)["id"]
    client.patch(f"/photos/{out}", json={"location_id": None})  # taken out by hand: stays out
    upload(client)
    with engine.begin() as conn:
        conn.execute(update(Photo).where(Photo.id.in_(ids)).values(location_id=None))
        conn.execute(Location.__table__.delete())

    run(monkeypatch, "group-photos")
    assert capsys.readouterr().out == "3 photos grouped\n"
    assert sorted(r["photos"] for r in listed(client)) == [1, 2]
    assert client.get(f"/photos/{out}").json()["location"] is None
    run(monkeypatch, "group-photos")
    assert capsys.readouterr().out == "0 photos grouped\n"


def test_migration_keeps_places_made_by_hand(client):
    place = client.post("/locations", json={"name": "Home", "lat": SALREU[0], "lon": SALREU[1]}).json()
    linked = upload(client)["id"]
    client.patch(f"/photos/{linked}", json={"location_id": place["id"]})
    unnamed = upload(client, MURTOSA)["location_id"]
    cfg = Config("alembic.ini")
    command.downgrade(cfg, "0002")
    command.upgrade(cfg, "head")
    after = client.get(f"/locations/{place['id']}").json()
    assert (after["name"], after["region"]["code"]) == ("Home", "PT-01")
    assert client.get(f"/locations/{unnamed}").json()["name"] == "Unnamed place"
    with Session(engine) as db:
        assert db.get(Photo, linked).location_manual
        assert db.scalar(select(func.count()).select_from(Location)) == 2
    assert places.RADIUS_M == 1000
