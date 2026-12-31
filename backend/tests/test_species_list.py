"""Loading the built-in species list (plan 0016 step 1a)."""

import csv
import gzip
from datetime import UTC, datetime
from decimal import Decimal

from alembic import command
from alembic.config import Config
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app import cli, species_list
from app.db import engine
from app.models import Species


def entry(scientific, en, pt=None, code=None, order=1) -> dict:
    return {
        "scientific_name": scientific,
        "name_en": en,
        "name_pt": pt,
        "family": "Ardeidae",
        "order_name": "Pelecaniformes",
        "ebird_code": code,
        "taxon_order": Decimal(order),
    }


STORK = entry("Ciconia ciconia", "White Stork", "Cegonha-branca", "whisto1", 1)
HERON = entry("Ardea cinerea", "Grey Heron", "Garça-real", "graher1", 2)
CROW = entry("Corvus corone", "Carrion Crow", "Gralha-preta", None, 3)
GROUSE = entry("Lagopus scotica", "Red Grouse", None, "wilpta1", 4)
LIST = [STORK, HERON, CROW, GROUSE]


def add(**fields) -> int:
    with Session(engine) as db:
        row = Species(**fields)
        db.add(row)
        db.commit()
        return row.id


def load(entries=LIST) -> species_list.Report:
    with Session(engine) as db:
        return species_list.load(db, entries)


def get(species_id: int) -> Species:
    with Session(engine) as db:
        return db.get(Species, species_id)


def counts(report) -> tuple[int, int, int]:
    return report.added, report.updated, report.unchanged


# --- the file ----------------------------------------------------------------------------------------------------


def test_the_list_that_ships_with_the_app():
    entries = species_list.read()
    assert len(entries) == 11172
    assert len({e["scientific_name"].lower() for e in entries}) == len(entries)
    codes = [e["ebird_code"] for e in entries if e["ebird_code"]]
    assert len(set(codes)) == len(codes) == len(entries) - 28
    assert all(e["name_en"] and e["family"] and e["order_name"] for e in entries)
    assert [e["taxon_order"] for e in entries] == list(range(1, len(entries) + 1))
    names = [e["name_pt"] for e in entries if e["name_pt"]]
    assert len(names) == 10964 + 14 and all(name[0].isupper() for name in names)


def test_the_portuguese_names_added_by_hand():
    with species_list.NAMES_PT.open(encoding="utf-8", newline="") as file:
        rows = list(csv.DictReader(file))
    with gzip.open(species_list.DATA, "rt", encoding="utf-8", newline="") as file:
        shipped = {row["scientific_name"]: row["name_pt"] for row in csv.DictReader(file)}
    assert len({row["scientific_name"] for row in rows}) == len(rows)
    # Only where the open list has none, each with its source, and never the name of another species
    assert all(shipped[row["scientific_name"]] == "" and row["source"].startswith("https://") for row in rows)
    names = [e["name_pt"].lower() for e in species_list.read() if e["name_pt"]]
    assert all(names.count(row["name_pt"].lower()) == 1 for row in rows)
    by_name = {e["scientific_name"]: e["name_pt"] for e in species_list.read()}
    assert by_name["Cecropis rufula"] == "Andorinha-ruiva"


def test_names_in_the_list():
    by_name = {e["scientific_name"]: e for e in species_list.read()}
    robin = by_name["Erithacus rubecula"]
    assert (robin["name_en"], robin["name_pt"], robin["ebird_code"], robin["family"], robin["order_name"]) == (
        "European Robin",
        "Pisco-de-peito-ruivo",
        "eurrob1",
        "Muscicapidae",
        "Passeriformes",
    )
    # In another genus in the list the Portuguese names come from
    assert by_name["Nannus troglodytes"]["name_pt"] == "Carriça-eurasiática"


def test_american_names_only_where_they_differ_and_never_another_species_name():
    entries = species_list.read()
    by_name = {e["scientific_name"]: e["name_en_us"] for e in entries}
    assert (by_name["Ardea cinerea"], by_name["Erithacus rubecula"]) == ("Gray Heron", None)
    american = [e["name_en_us"].lower() for e in entries if e["name_en_us"]]
    assert len(american) == len(set(american)) == 877
    assert not set(american) & {e["name_en"].lower() for e in entries}


# --- loading -----------------------------------------------------------------------------------------------------


def test_the_first_load_adds_every_species_and_a_second_changes_nothing():
    report = load()
    assert counts(report) == (4, 0, 0)
    assert report.lines() == ["4 added, 0 updated, 0 unchanged", "1 have no Portuguese name yet"]
    with Session(engine) as db:
        rows = db.scalars(select(Species).order_by(Species.taxon_order)).all()
    assert [{key: getattr(row, key) for key in STORK} for row in rows] == LIST
    assert counts(load()) == (0, 0, 4)


def test_an_earlier_ebird_import_is_replaced_and_keeps_its_ids():
    heron = add(scientific_name="Ardea cinerea", name_en="Gray Heron", name_pt="Garça", ebird_code="graher1")
    renamed = add(
        scientific_name="Lagopus lagopus scotica", name_en="Grouse", name_pt="Red Grouse", ebird_code="wilpta1"
    )
    assert counts(load()) == (2, 2, 0)
    assert (get(heron).name_en, get(heron).name_pt, get(heron).taxon_order) == ("Grey Heron", "Garça-real", 2)
    # Found by its code, and eBird's name cleared where the list has none
    assert (get(renamed).scientific_name, get(renamed).name_pt) == ("Lagopus scotica", None)


def test_a_code_only_an_ebird_import_gave_is_cleared():
    crow = add(scientific_name="Corvus corone", name_en="Crow", ebird_code="carcro1")
    load()
    assert (get(crow).ebird_code, get(crow).name_pt) == (None, "Gralha-preta")


def test_a_code_typed_by_hand_is_kept(client):
    typed = {"scientific_name": "Corvus corone", "name_en": "Crow", "ebird_code": "carcro1"}
    crow = client.post("/species", json=typed).json()["id"]
    load()
    assert (get(crow).ebird_code, get(crow).name_pt) == ("carcro1", "Gralha-preta")


def test_names_typed_by_hand_are_kept_and_the_missing_one_filled_in(client):
    mine = client.post("/species", json={"scientific_name": "ardea CINEREA", "name_pt": "Garça do rio"}).json()["id"]
    for expected in ((3, 1, 0), (0, 0, 4)):  # again: still not taken for names of an import
        assert counts(load()) == expected
        row = get(mine)
        assert (row.scientific_name, row.name_en, row.name_pt) == ("Ardea cinerea", "Grey Heron", "Garça do rio")
        assert (row.ebird_code, row.taxon_order) == ("graher1", 2)


def test_american_names_are_added_to_species_there_already(client):
    mine = client.post("/species", json={"scientific_name": "Ardea cinerea", "name_en": "My heron"}).json()["id"]
    assert counts(load([HERON | {"name_en_us": "Gray Heron"}])) == (0, 1, 0)
    assert (get(mine).name_en, get(mine).name_en_us) == ("My heron", "Gray Heron")


def test_a_species_in_the_trash_is_updated_and_stays_there():
    heron = add(scientific_name="Ardea cinerea", name_en="Heron", ebird_code="graher1", deleted_at=datetime.now(UTC))
    load()
    assert get(heron).name_en == "Grey Heron" and get(heron).deleted_at is not None


def test_species_the_list_does_not_have_stay_and_are_named_without_what_ebird_gave_them(client):
    hooded = add(scientific_name="Corvus cornix", name_en="Hooded Crow", ebird_code="hoocro1", taxon_order=20000)
    typed = {"scientific_name": "Mine", "name_en": "My bird", "ebird_code": "mine1", "taxon_order": 5}
    mine = client.post("/species", json=typed).json()["id"]
    for _ in range(2):  # again: nothing more to clear
        report = load()
        assert sorted(report.unlisted) == ["Corvus cornix", "Mine"]
        assert report.lines()[-1].startswith("Not in the list, kept") and "Corvus cornix, Mine" in report.lines()[-1]
        assert (get(hooded).name_en, get(hooded).ebird_code, get(hooded).taxon_order) == ("Hooded Crow", None, None)
        assert (get(mine).name_en, get(mine).ebird_code, get(mine).taxon_order) == ("My bird", "mine1", 5)


def test_a_species_only_an_ebird_import_had_can_be_merged_into_one_of_the_list(client):
    hooded = add(scientific_name="Corvus cornix", name_en="Hooded Crow", ebird_code="hoocro1", taxon_order=20000)
    load()
    (crow,) = client.get("/species", params={"q": "Corvus corone"}).json()
    assert client.post(f"/species/{hooded}/merge-into/{crow['id']}").status_code == 200


def test_a_rename_to_another_species_name_is_skipped():
    old = add(scientific_name="Ardea antiqua", name_en="Old", ebird_code="graher1")
    add(scientific_name="Ardea cinerea", name_en="Mine")
    report = load()
    assert report.skipped == ["Ardea antiqua → Ardea cinerea"] and report.unlisted == []
    assert "Skipped: the new scientific name belongs to another species" in report.lines()[-1]
    assert get(old).scientific_name == "Ardea antiqua"


# --- around it ---------------------------------------------------------------------------------------------------


def test_the_command(monkeypatch, capsys):
    monkeypatch.setattr(species_list, "read", lambda: LIST)
    monkeypatch.setattr("sys.argv", ["cli", "import-species"])
    cli.main()
    out = capsys.readouterr().out
    assert "4 added" in out and species_list.ATTRIBUTION in out


def test_a_species_of_the_list_without_a_code_cannot_be_merged_away(client):
    load()
    ids = {s["scientific_name"]: s["id"] for s in client.get("/species").json()}
    answer = client.post(f"/species/{ids['Corvus corone']}/merge-into/{ids['Ardea cinerea']}")
    assert answer.status_code == 400 and "added by hand" in answer.json()["detail"]


def test_the_migration_marks_the_names_typed_so_far():
    cfg = Config("alembic.ini")
    command.downgrade(cfg, "0003")
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO species (scientific_name, name_en, ebird_code) "
                "VALUES ('Mine', 'Mine', NULL), ('Imported', 'Imported', 'x1')"
            )
        )
    command.upgrade(cfg, "head")
    with Session(engine) as db:
        assert dict(db.execute(select(Species.scientific_name, Species.names_manual)).all()) == {
            "Mine": True,
            "Imported": False,
        }
