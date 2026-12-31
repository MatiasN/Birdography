"""Species from the keywords an editor saved into a photo (plan 0014)."""

import sys

import pytest
from sqlalchemy.orm import Session

from app import cli, exiftool, keywords
from app.db import engine
from app.models import Photo, Species
from tests.conftest import make_jpeg

SUBJECT, PATHS, IPTC = "XMP-dc:Subject", "XMP-lr:HierarchicalSubject", "IPTC:Keywords"


@pytest.fixture
def birds(client):
    """Species by scientific name."""
    rows = [
        ("Alcedo atthis", "Common Kingfisher", "Guarda-rios"),
        ("Ardea cinerea", "Grey Heron", "Garça-real"),
        ("Avis una", "Twin Bird", None),
        ("Avis altera", "Twin Bird", None),
    ]
    return {
        scientific: client.post("/species", json={"scientific_name": scientific, "name_en": en, "name_pt": pt}).json()[
            "id"
        ]
        for scientific, en, pt in rows
    }


def with_tags(tmp_path, *args) -> bytes:
    """A JPEG with tags written by ExifTool, as Lightroom's export or "Save metadata to file" leaves it."""
    path = tmp_path / "tagged.jpg"
    path.write_bytes(make_jpeg())
    exiftool._run("-overwrite_original", *args, "--", str(path))
    return path.read_bytes()


def upload(client, data, species_ids=()):
    form = {"species_ids": [str(i) for i in species_ids]}
    response = client.post("/photos", files={"file": ("bird.jpg", data, "image/jpeg")}, data=form)
    assert response.status_code == 201
    return response.json()


def names(photo):
    return [s["scientific_name"] for s in photo["species"]]


@pytest.mark.parametrize(
    ("tags", "words"),
    [
        ({}, []),
        ({SUBJECT: "Birds"}, ["Birds"]),
        ({SUBJECT: ["Birds", " Alcedo atthis ", "", "birds"]}, ["Birds", "Alcedo atthis"]),
        ({SUBJECT: ["Lagoon", 2026]}, ["Lagoon", "2026"]),
        ({IPTC: ["Heron"], SUBJECT: "Birds"}, ["Birds", "Heron"]),
        ({PATHS: "Birds|Kingfishers|Common Kingfisher"}, ["Birds", "Kingfishers", "Common Kingfisher"]),
        ({SUBJECT: "Heron", PATHS: ["Birds|Heron", "Places|Tejo"]}, ["Heron", "Birds", "Places", "Tejo"]),
    ],
)
def test_reading_keywords(tags, words):
    assert keywords.read(tags) == words


@pytest.mark.exiftool
def test_lightroom_keywords_tag_the_photo(client, birds, tmp_path):
    data = with_tags(
        tmp_path,
        "-XMP-dc:Subject=Birds",
        "-XMP-dc:Subject=Common Kingfisher",
        "-XMP-dc:Subject=Alcedo atthis",
        "-XMP-dc:Subject=Tejo estuary",
        "-XMP-lr:HierarchicalSubject=Birds|Kingfishers|Common Kingfisher",
    )
    photo = upload(client, data)
    assert names(photo) == ["Alcedo atthis"]
    assert photo["keywords"] == ["Birds", "Tejo estuary", "Kingfishers"]  # not the names of its species


@pytest.mark.exiftool
@pytest.mark.parametrize(
    ("word", "scientific"),
    [("GARCA REAL", "Ardea cinerea"), ("grey-heron", "Ardea cinerea"), ("guarda rios", "Alcedo atthis")],
)
def test_names_match_whatever_the_case_accents_and_hyphens(client, birds, tmp_path, word, scientific):
    assert names(upload(client, with_tags(tmp_path, f"-XMP-dc:Subject={word}"))) == [scientific]


@pytest.mark.exiftool
def test_american_names_match_and_are_not_listed_as_keywords(client, birds, tmp_path):
    with Session(engine) as db:
        db.get(Species, birds["Ardea cinerea"]).name_en_us = "Gray Heron"
        db.commit()
    photo = upload(client, with_tags(tmp_path, "-XMP-dc:Subject=Gray Heron", "-XMP-dc:Subject=Tejo estuary"))
    assert names(photo) == ["Ardea cinerea"]
    assert photo["keywords"] == ["Tejo estuary"]


@pytest.mark.exiftool
def test_several_species_keep_the_order_of_the_keywords(client, birds, tmp_path):
    data = with_tags(tmp_path, "-IPTC:Keywords=Grey Heron", "-IPTC:Keywords=Guarda-rios", "-IPTC:Keywords=Garça-real")
    assert names(upload(client, data)) == ["Ardea cinerea", "Alcedo atthis"]


@pytest.mark.exiftool
def test_part_of_a_name_and_a_name_two_species_share_say_nothing(client, birds, tmp_path):
    photo = upload(client, with_tags(tmp_path, "-XMP-dc:Subject=Heron", "-XMP-dc:Subject=Twin Bird"))
    assert names(photo) == []
    assert photo["keywords"] == ["Heron", "Twin Bird"]
    both = with_tags(tmp_path, "-XMP-dc:Subject=Twin Bird", "-XMP-dc:Subject=Avis altera")
    assert names(upload(client, both)) == ["Avis altera"]


@pytest.mark.exiftool
def test_species_picked_for_the_upload_win(client, birds, tmp_path):
    data = with_tags(tmp_path, "-XMP-dc:Subject=Grey Heron")
    photo = upload(client, data, [birds["Alcedo atthis"]])
    assert names(photo) == ["Alcedo atthis"]
    assert photo["keywords"] == ["Grey Heron"]


@pytest.mark.exiftool
def test_a_species_in_the_trash_is_not_used(client, birds, tmp_path):
    client.delete(f"/species/{birds['Ardea cinerea']}")
    assert names(upload(client, with_tags(tmp_path, "-XMP-dc:Subject=Grey Heron"))) == []


def test_nul_characters_in_a_list_of_keywords_are_dropped(monkeypatch, tmp_path):
    answer = b'[{"SourceFile": "x", "XMP-dc:Subject": ["He\\u0000ron", 2026], "IFD0:Make": "Ni\\u0000kon"}]'
    monkeypatch.setattr(exiftool, "_run", lambda *args: answer)
    assert exiftool.metadata(tmp_path) == {SUBJECT: ["Heron", 2026], "IFD0:Make": "Nikon"}


def test_command_tags_photos_uploaded_before(client, birds, monkeypatch, capsys):
    before, tagged, none = (upload(client, make_jpeg(), ids) for ids in ([], [birds["Alcedo atthis"]], []))
    with Session(engine) as db:
        for photo in (before, tagged):
            row = db.get(Photo, photo["id"])
            row.exif = {**row.exif, SUBJECT: ["Birds", "Grey Heron"]}
        db.commit()
    monkeypatch.setattr(sys, "argv", ["cli", "tag-from-keywords"])
    cli.main()
    assert capsys.readouterr().out == "1 photos tagged\n"
    assert names(client.get(f"/photos/{before['id']}").json()) == ["Ardea cinerea"]
    assert names(client.get(f"/photos/{tagged['id']}").json()) == ["Alcedo atthis"]
    assert names(client.get(f"/photos/{none['id']}").json()) == []
