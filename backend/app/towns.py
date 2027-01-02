"""The towns and villages of the map's search (plan 0020 §5).

They come with the app, in `towns.csv.gz` (built by `scripts/build_towns.py`), and a migration copies them into the
`towns` table, so what is typed in the search never leaves the server.
"""

import csv
import gzip
from pathlib import Path

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.db import literal, normalize
from app.models import Region, Town
from app.regions import code_at

DATA = Path(__file__).parent / "towns.csv.gz"
MAX_FOUND = 10


def read() -> list[dict]:
    """The rows of the data file: name, other names (joined by "|"; large towns only), population and position."""
    with gzip.open(DATA, "rt", encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


def find(db: Session, text: str) -> list[tuple[Town, Region | None]]:
    """Towns with a word of a name starting with the text, and the region each is in: those called exactly so first
    (London for "Londres"), then those whose own name starts with it, then those with another name that does, and the
    largest first among equals."""

    def named(pattern: str):
        return Town.names.like(normalize(pattern))

    text = literal(text)
    exact = named(f"%|{text}|%")
    query = (
        select(Town)
        .where(or_(named(f"%|{text}%"), named(f"% {text}%")))
        .order_by(exact.desc(), or_(exact, named(f"|{text}%")).desc(), named(f"%|{text}%").desc())
        .order_by(Town.population.desc(), Town.id)
        .limit(MAX_FOUND)
    )
    towns = db.scalars(query).all()
    return [(town, db.scalar(select(Region).where(Region.code == code_at(town.lat, town.lon)))) for town in towns]
