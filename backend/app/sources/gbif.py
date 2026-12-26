"""The species usually found in an area, from open data (plan 0016): eBird's yearly dataset on GBIF, CC BY 4.0.

It needs no key. GBIF is told the area and the month, and nothing about the user. It says what is usual, never what is
there today: the dataset comes out once a year and ends with the year before.
"""

import csv
import functools
import urllib.parse
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

from app.sources import SourceError, fetch_json, listed_name

SEARCH = "https://api.gbif.org/v1/occurrence/search"
DATASET = "4fa7b334-ce0d-4e88-aaae-2e0c138d049e"
ATTRIBUTION = "eBird Observation Dataset, Cornell Lab of Ornithology, via GBIF (doi.org/10.15468/aomfnb), CC BY 4.0"
REGION_NAMES = Path(__file__).parent / "ebird_regions.csv"
UNKNOWN = {"CP"}  # Clipperton has a code of its own at eBird, but GBIF refuses a question with it
YEARS = 10
PAGE = 1000  # the most names GBIF puts in one answer
SAYS = {429: "GBIF is getting too many requests right now. Try again in a while"}


def around(lat: float, lon: float, radius_km: int, month: int) -> dict[str, int]:
    """How often each species was reported within `radius_km` in this month of the last ten years, the most reported
    first, by its scientific name in lower case.

    The position is rounded to two decimals, about a kilometre. Raises `SourceError`."""
    return _species(geoDistance=f"{round(lat, 2)},{round(lon, 2)},{radius_km}km", month=month)


def country(code: str) -> dict[str, int]:
    """The same for a whole country ("PT") and all months. Raises `SourceError`."""
    return countries([code])


def countries(codes: list[str]) -> dict[str, int]:
    """The same for several countries together, such as a continent. Raises `SourceError`."""
    known = [code for code in codes if code not in UNKNOWN]
    return _species(country=known) if known else {}  # without a country it would be the whole world


def region(code: str, name: str) -> dict[str, int]:
    """The same for a region of a country ("PT-11", "Lisboa"). Raises `SourceError`.

    The reports carry eBird's name of the region instead of its code: `name`, or those the table has for it, which are
    several where eBird divides the country further."""
    return _species(country=code[:2], stateProvince=_region_names().get(code, [name]))


@functools.cache
def _region_names() -> dict[str, list[str]]:
    names = defaultdict(list)
    with REGION_NAMES.open(encoding="utf-8", newline="") as file:
        for row in csv.DictReader(file):
            names[row["code"]].append(row["ebird_name"])
    return dict(names)


def _species(**area) -> dict[str, int]:
    this_year = date.today().year
    query = {
        "datasetKey": DATASET,
        "year": f"{this_year - YEARS},{this_year}",  # this year's reports come out next year
        "facet": "verbatimScientificName",  # eBird's name for the species; GBIF's own list joins some of them
        "facetMincount": 1,
        "facetLimit": PAGE,
        "limit": 0,  # only the counts, not the reports
    } | area
    found: Counter[str] = Counter()
    try:
        while True:
            url = f"{SEARCH}?{urllib.parse.urlencode(query, doseq=True)}"
            page = fetch_json("GBIF", url, says=SAYS)["facets"][0]["counts"]
            for row in page:
                found[listed_name(row["name"])] += row["count"]  # two of eBird's species can be one
            if len(page) < PAGE:
                return dict(found.most_common())
            query["facetOffset"] = query.get("facetOffset", 0) + PAGE
    except (IndexError, KeyError, TypeError, ValueError) as err:
        raise SourceError("GBIF sent an answer Birdography doesn't understand") from err
