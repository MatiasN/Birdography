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


def add(client, scientific):
    return client.post("/species", json={"scientific_name": scientific, "name_en": scientific}).json()["id"]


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


def test_stats_need_a_login(anon):
    assert anon.get("/stats").status_code == 401
