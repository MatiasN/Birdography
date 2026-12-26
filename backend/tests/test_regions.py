"""Country and region of photos, from their position (plan 0011)."""

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app import regions
from app.db import engine
from app.models import Region
from tests.conftest import login, make_jpeg

LISBON = (38.72, -9.14)
BADAJOZ = (38.88, -6.97)
FAR_OUT = (36.2, -9.8)  # about 100 km off Cape St. Vincent


def upload(client, position=None):
    photo = client.post("/photos", files={"file": ("bird.jpg", make_jpeg(), "image/jpeg")}).json()
    if position:
        photo = move(client, photo["id"], position)
    return photo


def move(client, photo_id, position):
    lat, lon = position
    return client.patch(f"/photos/{photo_id}", json={"lat": lat, "lon": lon}).json()


@pytest.mark.parametrize(
    ("place", "position", "code"),
    [
        ("Lisbon", LISBON, "PT-11"),
        ("across the Tejo, another district", (38.76, -8.95), "PT-15"),
        ("the last hides before the border", (38.88, -7.16), "PT-12"),
        ("Badajoz, across it", BADAJOZ, "ES-EX"),
        ("Corvo, Azores", (39.70, -31.10), "PT-20"),
        ("the Farilhões, islets the map leaves out", (39.475, -9.545), "PT-10"),
        ("30 km off Sagres", (36.75, -9.2), "PT-08"),
        ("far out at sea", FAR_OUT, None),
        ("Gibraltar, a country without regions", (36.14, -5.35), "GI"),
        ("the Camargue: eBird's region, not the department", (43.45, 4.56), "FR-PAC"),
        ("London: the constituent country", (51.5, -0.12), "GB-ENG"),
        ("Attu, across the 180th meridian from the rest of Alaska", (52.9, 172.9), "US-AK"),
        ("the North Pole", (90, 0), None),
        # Where the map has the code or name of another region (BY_SHAPE in scripts/build_regions.py)
        ("Moscow", (55.75, 37.62), "RU-MOW"),
        ("Sergiyev Posad, outside it", (56.31, 38.13), "RU-MOS"),
        ("Gardez", (33.6, 69.22), "AF-PIA"),
        ("Baños, Ecuador", (-1.4, -78.42), "EC-T"),
        ("Tena, Ecuador", (-0.99, -77.81), "EC-N"),
        ("Asmara", (15.33, 38.93), "ER-MA"),
        ("Georgetown, Guyana", (6.8, -58.15), "GY-DE"),
        ("Lethem, Guyana", (3.38, -59.8), "GY-UT"),
        ("Salacgrīva", (57.75, 24.36), "LV-086"),
        ("Podčetrtek", (46.155, 15.595), "SI-092"),
        ("Lankaran", (38.75, 48.85), "AZ-LAN"),
        ("Lachin", (39.64, 46.3), "AZ-LAC"),
        ("Baganuur, a district of Ulaanbaatar", (47.78, 108.36), "MN-1"),
    ],
)
def test_region_at_a_position(place, position, code):
    with Session(engine) as db:
        assert db.scalar(select(regions.code_at(*position))) == code, place


def test_every_region_belongs_to_a_country_on_a_continent():
    with Session(engine) as db:
        rows = db.scalars(select(Region)).all()
        assert len(rows) == len(regions.read()) > 3500
        for region in rows:
            assert region.country_code == region.code[:2]
            assert (region.continent is not None) == (region.code == region.country_code), region.code
            assert region.country_name and region.country_continent
        portugal = {r.code: r.name for r in rows if r.country_code == "PT"}
        assert len(portugal) == 21  # the country, 18 districts, Azores and Madeira
        assert portugal["PT-07"] == "Évora"
        same = "SELECT country_code, name FROM regions WHERE code <> country_code GROUP BY 1, 2 HAVING count(*) > 1"
        assert db.execute(text(same)).all() == []
        shapes = "SELECT code FROM regions WHERE shape IS NOT NULL AND NOT ST_IsValid(shape)"
        assert db.scalars(text(shapes)).all() == []
        shapeless = (
            "SELECT code FROM regions r WHERE shape IS NULL AND NOT EXISTS (SELECT FROM regions WHERE "
            "country_code = r.code AND shape IS NOT NULL)"
        )
        assert db.scalars(text(shapeless)).all() == []


@pytest.mark.exiftool
def test_uploaded_photo_gets_its_region_from_the_gps(client):
    data = make_jpeg(lat=41, lon=-8)
    photo = client.post("/photos", files={"file": ("bird.jpg", data, "image/jpeg")}).json()
    assert photo["region"] == {
        "code": "PT-18",
        "name": "Viseu",
        "country_code": "PT",
        "country": "Portugal",
        "continent": "Europe",
    }


def test_region_follows_the_position(client):
    photo = upload(client)
    assert photo["region"] is None
    assert move(client, photo["id"], LISBON)["region"]["code"] == "PT-11"
    assert move(client, photo["id"], BADAJOZ)["region"]["name"] == "Extremadura"
    assert move(client, photo["id"], FAR_OUT)["region"] is None
    assert move(client, photo["id"], LISBON)["region"]["code"] == "PT-11"
    assert move(client, photo["id"], (None, None))["region"] is None  # back to the camera's, which has none


def test_a_country_without_regions_is_its_own_region(client):
    region = upload(client, (36.14, -5.35))["region"]
    assert (region["code"], region["name"], region["country"]) == ("GI", "Gibraltar", "Gibraltar")


def test_region_filter_takes_a_region_a_whole_country_or_a_continent(client):
    lisbon = upload(client, LISBON)["id"]
    evora = upload(client, (38.57, -7.91))["id"]
    badajoz = upload(client, BADAJOZ)["id"]
    gibraltar = upload(client, (36.14, -5.35))["id"]  # a country without regions
    kruger = upload(client, (-24, 31.5))["id"]
    upload(client)

    def ids(region):
        return sorted(p["id"] for p in client.get("/photos", params={"region": region}).json())

    assert ids("PT-11") == [lisbon]
    assert ids("PT") == [lisbon, evora]
    assert ids("ES") == [badajoz]
    assert ids("Europe") == [lisbon, evora, badajoz, gibraltar]
    assert ids("Africa") == [kruger]
    assert ids("Asia") == ids("europe") == []
    assert ids("PT-1") == []  # not a prefix of PT-11
    assert ids("%") == []
    assert client.get("/photos/summary", params={"region": "PT"}).json()["photos"] == 2
    assert [p["id"] for p in client.get("/photos/points", params={"region": "ES-EX"}).json()] == [badajoz]


def test_regions_are_the_users_own_with_counts(client):
    for position in (LISBON, LISBON, BADAJOZ, (38.57, -7.91), (-24, 31.5), FAR_OUT):
        upload(client, position)
    upload(client)
    trashed = upload(client, (48.85, 2.35))
    client.delete(f"/photos/{trashed['id']}")
    upload(login("other@example.org"), (51.5, -0.12))

    listed = client.get("/photos/regions").json()
    assert [(r["region"]["continent"], r["region"]["country"], r["region"]["name"], r["photos"]) for r in listed] == [
        ("Africa", "South Africa", "Limpopo", 1),
        ("Europe", "Portugal", "Évora", 1),
        ("Europe", "Portugal", "Lisboa", 2),
        ("Europe", "Spain", "Extremadura", 1),
    ]
    assert login("empty@example.org").get("/photos/regions").json() == []


def test_migration_gives_photos_already_there_their_region(client):
    lisbon, sea, islet, loose = (upload(client, p)["id"] for p in (LISBON, FAR_OUT, (39.475, -9.545), None))
    cfg = Config("alembic.ini")
    command.downgrade(cfg, "0001")
    command.upgrade(cfg, "0002")
    command.upgrade(cfg, "head")
    found = {p["id"]: p["region"] and p["region"]["code"] for p in client.get("/photos").json()}
    assert found == {lisbon: "PT-11", sea: None, islet: "PT-10", loose: None}


def test_migration_corrects_regions_that_had_the_code_of_another(client):
    banos, baganuur, lisbon = (upload(client, p)["id"] for p in ((-1.4, -78.42), (47.78, 108.36), LISBON))
    cfg = Config("alembic.ini")
    command.downgrade(cfg, "0005")
    with engine.begin() as conn:  # as it was before
        conn.execute(text("UPDATE regions SET name = 'Napo' WHERE code = 'EC-T'"))
        conn.execute(
            text(
                "INSERT INTO regions (code, country_code, name, shape) "
                "SELECT 'MN-064', 'MN', 'Govĭ-Sümber', ST_Multi(ST_MakeEnvelope(108.2, 47.6, 108.5, 47.9, 4326))"
            )
        )
        for table in ("photos", "locations"):
            conn.execute(text(f"UPDATE {table} SET region_code = 'EC-N' WHERE region_code = 'EC-T'"))
            conn.execute(text(f"UPDATE {table} SET region_code = 'MN-064' WHERE region_code = 'MN-1'"))
        conn.execute(
            text("INSERT INTO area_species SELECT area, '{}', now() FROM unnest(ARRAY['EC-T', 'EC', 'PT-11']) area")
        )
    command.upgrade(cfg, "head")
    found = {p["id"]: (p["region"]["code"], p["region"]["name"]) for p in client.get("/photos").json()}
    assert found == {banos: ("EC-T", "Tungurahua"), baganuur: ("MN-1", "Ulaanbaatar"), lisbon: ("PT-11", "Lisboa")}
    assert sorted(p["region"]["code"] for p in client.get("/locations").json()) == ["EC-T", "MN-1", "PT-11"]
    with Session(engine) as db:
        assert db.get(Region, "MN-064") is None
        assert sorted(db.scalars(text("SELECT area FROM area_species"))) == ["EC", "PT-11"]
