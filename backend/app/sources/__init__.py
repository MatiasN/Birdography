"""Where facts about birds in the wild come from (plan 0016 §5). Each source is one file."""

import csv
import functools
from pathlib import Path

NAMES = Path(__file__).parent / "ebird_names.csv"


class SourceError(Exception):
    """The source can't answer; the message says why, for the user."""


def listed_name(ebird_name: str) -> str:
    """What the species list calls a species, by the scientific name eBird gives it; in lower case. Two of eBird's
    species can be one in the list."""
    name = ebird_name.lower()
    return _names().get(name, name)


@functools.cache
def _names() -> dict[str, str]:
    with NAMES.open(encoding="utf-8", newline="") as file:
        return {row["ebird_name"].lower(): row["scientific_name"].lower() for row in csv.DictReader(file)}
