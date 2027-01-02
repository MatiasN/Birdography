"""Towns and villages in the map's search (plan 0020 §5)."""

import pytest
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app import towns
from app.db import engine
from app.models import Town


def find(client, q):
    return client.get("/near/towns", params={"q": q}).json()


def names(client, q):
    return [(town["name"], town["region"]["country"]) for town in find(client, q)]


def test_a_village_has_its_region_and_position(client):
    (salreu,) = find(client, " salreu ")
    assert salreu["name"] == "Salreu"
    assert salreu["region"]["name"] == "Aveiro" and salreu["region"]["country"] == "Portugal"
    assert salreu["lat"] == pytest.approx(40.74, abs=0.02) and salreu["lon"] == pytest.approx(-8.56, abs=0.02)


@pytest.mark.parametrize("q", ["Évora", "evora", "EVORA"])
def test_case_and_accents_do_not_matter(client, q):
    assert names(client, q)[0] == ("Évora", "Portugal")


def test_hyphens_do_not_matter(client):
    assert names(client, "stratford upon avon") == names(client, "Stratford-upon-Avon") != []


def test_a_large_town_is_found_by_its_other_names(client):
    assert names(client, "Lisboa")[0] == names(client, "Lisbon")[0] == ("Lisbon", "Portugal")
    assert names(client, "Sevilha")[0] == ("Sevilla", "Spain")


def test_any_word_of_the_name_counts_but_not_the_middle_of_one(client):
    assert ("Vila Nova de Gaia", "Portugal") in names(client, "nova de gaia")
    assert names(client, "alreu") == []


def test_the_best_matches_come_first():
    """Any name that is exactly it, then the town's own name starting with it, then another name that does, then later
    words; the largest first among equals."""
    some = [
        ("Azzz", "|azzz|", 9999),
        ("Later word", "|aaa zzz|", 9000),
        ("Other name", "|other name|zzzland|", 8000),
        ("Own name", "|zzzton|", 500),
        ("Exact", "|zzz|", 10),
        ("Exact, by another name", "|exact|zzz|", 20),
    ]
    with Session(engine) as db:  # never committed
        db.add_all(Town(name=n, names=names, population=p, lat=38.7, lon=-9.1) for n, names, p in some)
        found = [town.name for town, _ in towns.find(db, "zzz")]
    assert found == ["Exact, by another name", "Exact", "Own name", "Other name", "Later word"]


def test_what_is_typed_is_taken_literally(client):
    assert find(client, "100%") == find(client, "s_lreu") == find(client, "a\\b") == []
    assert client.get("/near/towns", params={"q": "f"}).status_code == 422
    assert len(find(client, "san")) == towns.MAX_FOUND


def test_a_town_far_from_every_region_has_none():
    with Session(engine) as db:  # never committed
        db.execute(delete(Town))
        db.add(Town(name="Nowhere", names="|nowhere|", population=1, lat=0, lon=-30))
        ((town, region),) = towns.find(db, "nowhere")
        assert town.name == "Nowhere" and region is None


def test_the_file_matches_the_table():
    rows = towns.read()
    with Session(engine) as db:
        assert db.query(Town).count() == len(rows) > 200_000
