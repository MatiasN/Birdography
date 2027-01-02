# /// script
# requires-python = ">=3.13"
# dependencies = ["geonamescache==3.0.2"]
# ///
"""Build app/towns.csv.gz: the towns and villages of the map's search (plan 0020 §5).

    uv run --script scripts/build_towns.py

They are GeoNames' `cities500` (CC BY 4.0), the places with some 500 people or more, taken from a fixed version of the
geonamescache package, so that the same version gives the same file. Run it by hand to update the data, and commit the
result with a migration that loads it.
"""

import csv
import gzip
import io
from pathlib import Path

from geonamescache import GeonamesCache

OUTPUT = Path(__file__).parents[1] / "app" / "towns.csv.gz"
DECIMALS = 3  # of the coordinates; about 100 m
# GeoNames has one main name for a town, often the English one ("Lisbon", "Seville"). Towns of this size keep their
# others too ("Lisboa", "Sevilha"); for all of them the file would be twice as large.
OTHER_NAMES_FROM = 100_000


def other_names(town: dict) -> list[str]:
    """The town's other names in the Latin alphabet, without airport codes ("LIS") and transcriptions ("li si ben")."""
    names = {name.strip() for name in town["alternatenames"]} - {town["name"]}
    return sorted(
        name
        for name in names
        if name[:1].isupper() and not name.isupper() and "|" not in name and all(ord(letter) < 0x250 for letter in name)
    )


def in_order(town: dict) -> tuple:
    """By country, which also makes the file smaller."""
    return town["countrycode"], town["name"], town["geonameid"]


def main():
    towns = sorted(GeonamesCache(min_city_population=500).get_cities().values(), key=in_order)
    text = io.StringIO()
    writer = csv.writer(text, lineterminator="\n")
    writer.writerow(["name", "other_names", "population", "lat", "lon"])
    for town in towns:
        others = other_names(town) if town["population"] >= OTHER_NAMES_FROM else []
        lat, lon = (round(town[axis], DECIMALS) for axis in ("latitude", "longitude"))
        writer.writerow([town["name"], "|".join(others), town["population"], lat, lon])
    OUTPUT.write_bytes(gzip.compress(text.getvalue().encode(), 9, mtime=0))
    print(f"{len(towns)} towns, {OUTPUT.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
