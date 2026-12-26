"""Build app/sources/ebird_regions.csv: what eBird calls a region, where that isn't the name it has here (plan 0016 §6).

    uv run python scripts/build_region_names.py    # asks GBIF about 1,500 times, in some 15 minutes

GBIF's copy of eBird's reports has the name of the region instead of its code. A name that a region of the country
has here is that region. The others go to the region most like it, by how the names are written and where some of the
reports are. A region can so get several: eBird divides Denmark into more regions than the map. It reads the regions
from the database, so that needs to run. Read the names it prints as left out, and correct the result with `FIXED`.
"""

import csv
import io
import json
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from difflib import SequenceMatcher

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import engine
from app.models import Region
from app.regions import code_at
from app.sources.gbif import DATASET, REGION_NAMES, SEARCH

LIKE_ENOUGH = 0.8  # of 2: one for the same name, one for having all the reports
# Country and eBird's name → the region, or None for none of them, where the comparison gets it wrong. Found by
# comparing the result with the codes and names in Cornell's auk package.
FIXED = {
    ("BT", "Dagana"): "BT-22", ("BY", "Minskaja voblasc'"): "BY-MI", ("CI", "18 Montagnes (Région des)"): "CI-06",
    ("CY", "Ammochostos"): "CY-04", ("EE", "Võrumaa"): "EE-86", ("ER", "Maakel"): "ER-MA",
    ("ER", "Semien-Keih-Bahri"): "ER-SK", ("IN", "Daman and Diu"): "IN-DH", ("KG", "Chü"): "KG-C",
    ("KH", "Otdâr Méanchey"): "KH-22", ("LC", "Saint Lucia"): None, ("LV", "Krimulda"): "LV-048",
    ("LV", "Ligatne"): "LV-055", ("LV", "Ludza"): "LV-058", ("MN", "Govi-Sümber"): "MN-064",
    ("PE", "El Callao"): "PE-CAL", ("SD", "West Darfur"): "SD-DW", ("TD", "Logone-Oriental"): "TD-LR",
    ("TD", "Mayo-Kébbi-Est"): "TD-ME", ("UM", "Hawaii"): None,
    # Vietnam joined its provinces in 2025, and each new one has the name of one of the old, which the map still has
    ("VN", "Can Tho city"): "VN-48", ("VN", "Hung Yen"): "VN-66", ("VN", "Quang Ngai"): "VN-29",
    ("VN", "Quang Tri"): "VN-25", ("VN", "Tay Ninh"): "VN-37", ("VN", "Thai Nguyen"): "VN-69",
    ("VN", "Tuyen Quang"): "VN-07",
}  # fmt: skip


def ask(**query):
    url = f"{SEARCH}?{urllib.parse.urlencode({'datasetKey': DATASET} | query)}"
    for wait in (5, 10, 20, 40, 80, None):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Birdography"})) as answer:
                return json.load(answer)
        except urllib.error.HTTPError as err:
            if err.code != 429 or wait is None:  # too many requests
                raise
            time.sleep(wait)


def names_in(country: str) -> list[str]:
    facets = ask(country=country, facet="stateProvince", facetLimit=1000, limit=0)["facets"]
    return [row["name"] for row in facets[0]["counts"]] if facets else []


def places_of(country: str, name: str) -> set[tuple[float, float]]:
    """Where some of its reports are, about a kilometre apart."""
    reports = ask(country=country, stateProvince=name, limit=100)["results"]
    return {(round(row["decimalLatitude"], 2), round(row["decimalLongitude"], 2)) for row in reports}


def plain(name: str) -> str:
    """Without accents, and what eBird adds in brackets: "Kranj (urbane commune)", "Attapu [Attopeu]"."""
    letters = unicodedata.normalize("NFKD", name.split(" (")[0].split(" [")[0])
    return "".join(letter for letter in letters if letter.isalnum()).lower()


def most_like(db: Session, name: str, regions: list[Region], places: set[tuple[float, float]]) -> str | None:
    inside = Counter(db.scalar(select(code_at(*place))) for place in places)

    def likeness(region: Region) -> float:
        written = SequenceMatcher(None, plain(name), plain(region.name)).ratio()
        return written + inside[region.code] / max(len(places), 1)

    best = max(regions, key=likeness)
    return best.code if likeness(best) >= LIKE_ENOUGH else None


def main() -> None:
    names = defaultdict(list)  # of each region, by code
    left_out = []
    with Session(engine) as db:
        divided = defaultdict(list)
        for region in db.scalars(select(Region).where(Region.code != Region.country_code).order_by(Region.code)):
            divided[region.country].append(region)
        for country, regions in divided.items():
            known = Counter(region.name for region in regions)
            codes = {region.name: region.code for region in regions if known[region.name] == 1}
            for name in names_in(country.code):
                if name in codes:
                    code = codes[name]
                elif (country.code, name) in FIXED:
                    code = FIXED[country.code, name]
                elif name == country.name:  # reports without a region
                    code = None
                else:
                    code = most_like(db, name, regions, places_of(country.code, name))
                if code:
                    names[code].append(name)
                else:
                    left_out.append(f"{country.code} {name}")
        everything = [region for regions in divided.values() for region in regions]
    text = io.StringIO()
    out = csv.writer(text, lineterminator="\n")
    out.writerow(("code", "ebird_name"))
    for region in everything:
        if names[region.code] != [region.name]:
            out.writerows((region.code, name) for name in sorted(names[region.code]))
    REGION_NAMES.write_text(text.getvalue(), encoding="utf-8", newline="")
    print("Left out:", "; ".join(left_out))
    print("Regions without reports:", "; ".join(f"{r.code} {r.name}" for r in everything if not names[r.code]))


if __name__ == "__main__":
    main()
