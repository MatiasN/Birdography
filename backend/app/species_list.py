"""The built-in species list, from open data (plan 0016 step 1a).

It ships with the app in `species.csv.gz` (built by `scripts/build_species.py`), so loading it needs no internet
connection and no key.
"""

import csv
import gzip
from dataclasses import dataclass, field
from decimal import Decimal
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Species

DATA = Path(__file__).parent / "species.csv.gz"
# Portuguese names the open list lacks, looked up one by one, each with the page it is from
NAMES_PT = Path(__file__).parent / "names_pt.csv"
ATTRIBUTION = (
    "Species, order and English names: AviList Core Team, AviList v2026 (doi.org/10.2173/avilist.v2026), CC BY 4.0\n"
    "Portuguese names: P. Alves, G. Elias, J. Frade, P. Nicolau and J. Pereira, Aves do Mundo (avesdomundo.info), in "
    "the IOC World Bird List v15.2 (doi.org/10.14344/IOC.ML.15.2), CC BY 3.0"
)


@dataclass
class Report:
    added: int = 0
    updated: int = 0
    unchanged: int = 0
    unnamed: int = 0  # species of the list without a Portuguese name
    unlisted: list[str] = field(default_factory=list)  # species the list doesn't have, which are kept
    skipped: list[str] = field(default_factory=list)  # renames that clash with another species

    def lines(self) -> list[str]:
        out = [
            f"{self.added} added, {self.updated} updated, {self.unchanged} unchanged",
            f"{self.unnamed} have no Portuguese name yet",
        ]
        for title, names in (
            ("Not in the list, kept (`merge-species` moves their photos to another species)", self.unlisted),
            ("Skipped: the new scientific name belongs to another species", self.skipped),
        ):
            if names:
                out.append(f"{title}: {', '.join(sorted(names))}")
        return out


def read() -> list[dict]:
    """The species as `Species` fields, in taxonomic order; blank ones are None."""
    with NAMES_PT.open(encoding="utf-8", newline="") as file:
        by_hand = {row["scientific_name"]: row["name_pt"] for row in csv.DictReader(file)}
    with gzip.open(DATA, "rt", encoding="utf-8", newline="") as file:
        entries = [
            {key: value or None for key, value in row.items()} | {"taxon_order": Decimal(place)}
            for place, row in enumerate(csv.DictReader(file), 1)
        ]
    for entry in entries:
        entry["name_pt"] = entry["name_pt"] or by_hand.get(entry["scientific_name"])
    return entries


def _changes(row: Species, entry: dict) -> dict:
    """What the list changes in a species that is there already. Names typed by hand stay, and only gaps are filled.
    So does a code typed by hand; one the list lacks came from eBird's API, with an import of before, and goes."""
    kept = {key for key in ("name_en", "name_pt") if row.names_manual and getattr(row, key)}
    if entry["ebird_code"] is None and row.names_manual:
        kept.add("ebird_code")
    return {key: value for key, value in entry.items() if key not in kept and getattr(row, key) != value}


def load(db: Session, entries: list[dict]) -> Report:
    """Add and update species from the list, in one transaction.

    A species is found by its eBird code, which survives renames, else by its scientific name (any case). It keeps its
    id, so photos keep their species. One in the trash is updated but stays there. Nothing is deleted: a species the
    list doesn't have only loses the code and place in the order that an import from eBird's API gave it.
    """
    report = Report(unnamed=sum(entry["name_pt"] is None for entry in entries))
    rows = db.scalars(select(Species)).all()
    by_code = {row.ebird_code: row for row in rows if row.ebird_code}
    by_name = {row.scientific_name.lower(): row for row in rows}
    seen = set()
    for entry in entries:
        name = entry["scientific_name"]
        namesake = by_name.get(name.lower())
        row = by_code.get(entry["ebird_code"]) or namesake
        if row is None:
            db.add(Species(**entry))
            report.added += 1
            continue
        seen.add(row.id)
        if namesake is not None and namesake is not row:
            seen.add(namesake.id)
            report.skipped.append(f"{row.scientific_name} → {name}")
        elif changes := _changes(row, entry):
            for key, value in changes.items():
                setattr(row, key, value)
            report.updated += 1
        else:
            report.unchanged += 1
    for row in rows:
        if row.id not in seen:
            report.unlisted.append(row.scientific_name)
            if not row.names_manual:
                row.ebird_code = row.taxon_order = None
    db.commit()
    return report
