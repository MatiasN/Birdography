"""The stats of the profile page (plan 0018)."""

import pytest

from tests.conftest import login, make_jpeg, trash_species

SALREU = {"lat": 40.735, "lon": -8.585}
MURTOSA = {"lat": 40.735, "lon": -8.640}  # 4.6 km west


@pytest.fixture
def heron(client):
    return add(client, "Ardea cinerea")


@pytest.fixture
def stork(client):
    return add(client, "Ciconia ciconia")


def add(client, scientific, family=None):
    species = {"scientific_name": scientific, "name_en": scientific, "family": family}
    return client.post("/species", json=species).json()["id"]


def upload(client, *species, at=None):
    form = {"species_ids": [str(i) for i in species]}
    photo = client.post("/photos", files={"file": ("bird.jpg", make_jpeg(), "image/jpeg")}, data=form).json()["id"]
    return client.patch(f"/photos/{photo}", json=at).json() if at else {"id": photo}


def totals(client):
    body = client.get("/stats").raise_for_status().json()
    return body["photos"], body["species"], body["places"]


def test_totals_agree_with_the_lists_they_link_to(client, heron, stork):
    add(client, "Upupa epops")  # never photographed
    upload(client, heron, stork, at=SALREU)
    upload(client, heron, at=SALREU)
    upload(client, at=MURTOSA)
    upload(client)  # neither species nor place

    assert totals(client) == (4, 2, 2)
    assert totals(client) == tuple(len(client.get(f"/photos{path}").json()) for path in ("", "/species", "/locations"))


def test_an_account_without_photos(client, heron):
    assert client.get("/stats").json() == {
        "photos": 0,
        "species": 0,
        "places": 0,
        "undated": {"photos": 0, "species": 0},
        "years": [],
        "families": [],
        "top_places": [],
    }


def test_the_trash_does_not_count(client, heron, stork):
    upload(client, heron, at=SALREU)
    gone = upload(client, stork, at=MURTOSA)
    assert totals(client) == (2, 2, 2)

    client.delete(f"/photos/{gone['id']}").raise_for_status()
    assert totals(client) == (1, 1, 1)
    trash_species(heron)
    assert totals(client) == (1, 0, 1)


def test_a_place_in_the_trash_does_not_count(client):
    photo = upload(client, at=SALREU)
    client.delete(f"/locations/{photo['location_id']}").raise_for_status()
    assert totals(client) == (1, 0, len(client.get("/photos/locations").json())) == (1, 0, 0)


def test_another_account_has_stats_of_its_own(client, heron):
    upload(login("other@example.org"), heron, at=SALREU)
    assert totals(client) == (0, 0, 0)


def taken(day, time="12:00:00"):
    return {"taken_at_local": f"{day}T{time}"}


def years(client):
    """{year: (photos, new species)}, in the order of the answer."""
    body = client.get("/stats").raise_for_status().json()
    return {y["year"]: (y["photos"], y["new_species"]) for y in body["years"]}


def test_a_species_is_new_in_the_year_of_its_first_photo(client, heron, stork):
    upload(client, heron, at=taken("2023-05-01"))
    upload(client, heron, stork, at=taken("2025-05-01"))
    upload(client, heron, at=taken("2026-05-01"))  # nothing new
    assert list(years(client).items()) == [(2026, (1, 0)), (2025, (1, 1)), (2023, (1, 1))]  # no row for 2024

    upload(client, stork, at=taken("2021-05-01"))  # an older photo, uploaded later
    assert years(client) == {2026: (1, 0), 2025: (1, 0), 2023: (1, 1), 2021: (1, 1)}


def test_years_follow_the_cameras_clock_as_the_catalogue_does(client, heron):
    upload(client, heron, at=taken("2025-12-31", "23:59:59-05:00"))  # already 2026 in UTC
    upload(client, heron, at=taken("2026-01-01", "00:00:00+09:00"))  # still 2025 in UTC
    assert years(client) == {2026: (1, 0), 2025: (1, 1)}
    for year, (photos, _) in years(client).items():
        days = {"date_from": f"{year}-01-01", "date_to": f"{year}-12-31"}
        assert client.get("/photos/summary", params=days).json()["photos"] == photos


def test_what_has_no_date_is_in_no_year(client, heron, stork):
    upload(client, heron, at=taken("2026-05-01"))
    upload(client, heron)
    upload(client, stork)
    upload(client)
    body = client.get("/stats").json()
    assert body["undated"] == {"photos": 3, "species": 1}  # the heron has a dated photo
    assert years(client) == {2026: (1, 1)}
    assert (body["photos"], body["species"]) == (4, 2)


def test_the_trash_is_in_no_year(client, heron, stork):
    upload(client, heron, at=taken("2026-05-01"))
    first = upload(client, heron, at=taken("2024-05-01"))
    upload(client, stork, at=taken("2026-05-02"))
    client.delete(f"/photos/{first['id']}").raise_for_status()
    trash_species(stork)
    assert years(client) == {2026: (2, 1)}


def families(client):
    """[(family, photos, species)], in the order of the answer."""
    body = client.get("/stats").raise_for_status().json()
    return [(f["family"], f["photos"], f["species"]) for f in body["families"]]


def test_families_with_most_species_come_first(client, stork):
    grey, purple = add(client, "Ardea cinerea", "Ardeidae"), add(client, "Ardea purpurea", "Ardeidae")
    robin = add(client, "Erithacus rubecula", "Muscicapidae")
    hoopoe = add(client, "Upupa epops", "Upupidae")
    kingfisher = add(client, "Alcedo atthis", "Alcedinidae")
    add(client, "Apus apus", "Apodidae")  # never photographed
    upload(client, grey, purple)  # two herons, one photo of the family
    upload(client, grey, robin)  # one photo of each family
    upload(client, robin)
    upload(client, robin)
    upload(client, hoopoe)
    upload(client, kingfisher)
    for _ in range(4):
        upload(client, stork)  # no family: last, however many
    assert families(client) == [
        ("Ardeidae", 2, 2),
        ("Muscicapidae", 3, 1),
        ("Alcedinidae", 1, 1),
        ("Upupidae", 1, 1),
        (None, 4, 1),
    ]


def test_the_trash_is_in_no_family(client):
    grey, purple = add(client, "Ardea cinerea", "Ardeidae"), add(client, "Ardea purpurea", "Ardeidae")
    robin = add(client, "Erithacus rubecula", "Muscicapidae")
    upload(client, grey)
    upload(client, purple)
    gone = upload(client, robin)
    client.delete(f"/photos/{gone['id']}").raise_for_status()
    trash_species(purple)
    assert families(client) == [("Ardeidae", 1, 1)]


def test_families_and_places_are_the_users_own(client):
    upload(login("other@example.org"), add(client, "Ardea cinerea", "Ardeidae"), at=SALREU)
    body = client.get("/stats").json()
    assert (body["families"], body["top_places"]) == ([], [])


def test_top_places_are_the_five_with_most_photos(client, heron, stork):
    spots = [{"lat": 40.0 + i / 10, "lon": -8.0} for i in range(6)]
    for i, spot in enumerate(spots):
        for day in range(1 if i < 2 else i):
            upload(client, heron, at=spot | taken(f"2026-0{i + 1}-0{day + 1}"))
    upload(client, heron, stork, at=spots[5] | taken("2026-06-09"))
    upload(client)  # no place

    body = client.get("/stats").raise_for_status().json()
    top = body["top_places"]
    # The first two spots have one photo each: only the latest visited is in.
    assert [(p["location"]["lat"], p["photos"], p["species"]) for p in top] == [
        (40.5, 6, 2),
        (40.4, 4, 1),
        (40.3, 3, 1),
        (40.2, 2, 1),
        (40.1, 1, 1),
    ]
    assert body["places"] == 6
    everywhere = {p["location"]["id"]: p for p in client.get("/photos/locations").json()}
    for place in top:
        assert place == {key: everywhere[place["location"]["id"]][key] for key in ("location", "photos", "species")}


def test_stats_need_a_login(anon):
    assert anon.get("/stats").status_code == 401
