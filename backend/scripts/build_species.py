# /// script
# requires-python = ">=3.13"
# dependencies = ["openpyxl==3.1.5"]
# ///
"""Build app/species.csv.gz: every bird species with its names, from open lists (plan 0016 step 1a).

    uv run --script scripts/build_species.py AviList-v2026-20Oct2026-extended-version.xlsx "Multiling IOC 15.2.xlsx"

Species, their order and English names are AviList's (CC BY 4.0), and so is Cornell's species code, which links to
eBird and finds the species of an earlier import. American names are those of Clements, also in AviList's file, kept
only where they differ. Portuguese names are those of Portugal in the IOC World Bird List's
multilingual edition (CC BY 3.0). Download both by hand, since AviList's site turns scripts away:

    https://www.avilist.org/checklist/v2026/
    https://www.worldbirdnames.org/new/ioc-lists/master-list-2/

Prints the species left without a Portuguese name. For a new edition, change the checksums, run it, commit the
result, and update ATTRIBUTION in app/species_list.py and the README's credits.
"""

import csv
import gzip
import hashlib
import io
import re
import sys
import unicodedata
from pathlib import Path

from openpyxl import load_workbook

AVILIST_SHA256 = "df031d392b766673ce8a9eb37b8e57a91baabf9576b6b2bcfd6cf9aa4902797d"
IOC_SHA256 = "fb130d0d2431867ca7cf562de385651ea0f7c7515c28d685e715199c97cd5d82"
OUTPUT = Path(__file__).parents[1] / "app" / "species.csv.gz"
COLUMNS = ("scientific_name", "name_en", "name_en_us", "name_pt", "family", "order_name", "ebird_code")
# Latin endings that change with the genus a species is put in: "holosericea", "holosericeus".
ENDING = re.compile(r"(us|a|um|is|e|os|on|er|ra|rum)$")


def read(path: str, sha256: str) -> list[dict[str, str]]:
    """The first sheet's rows by column title, blank cells as ""."""
    data = Path(path).read_bytes()
    if (digest := hashlib.sha256(data).hexdigest()) != sha256:
        raise SystemExit(f"{path}: sha256 {digest} is not the edition this script was written for ({sha256})")
    rows = load_workbook(io.BytesIO(data), read_only=True).worksheets[0].iter_rows(values_only=True)
    titles = next(rows)
    return [
        {title: str(value).strip() if value is not None else "" for title, value in zip(titles, row, strict=False)}
        for row in rows
    ]


def stem(scientific_name: str) -> str:
    return ENDING.sub("", scientific_name.split()[-1])


def normalize(name: str) -> str:
    """Without case, accents and hyphens, as `app.db.normalize` compares names."""
    letters = unicodedata.normalize("NFKD", name.lower().replace("-", " "))
    return "".join(letter for letter in letters if not unicodedata.combining(letter))


def american(row: dict[str, str]) -> str:
    """The Clements name, or "" when it is AviList's too."""
    name = row["ENGLISH NAME: CLEMENTS v2026"]
    return "" if normalize(name) == normalize(row["ENGLISH NAME: AVILIST"]) else name


def portuguese(species: list[dict], ioc: list[dict]) -> dict[str, str]:
    """Portuguese names by AviList's scientific name. A species the lists put in different genera is the same one
    when its English name is the same and its own name differs at most in the ending."""
    listed = {row["SCIENTIFIC NAME"] for row in species}
    by_name = {row["IOC_15.2"]: row for row in ioc}
    moved = {row["English"].lower(): row for row in ioc if row["IOC_15.2"] not in listed}
    names = {}
    for row in species:
        scientific = row["SCIENTIFIC NAME"]
        found = by_name.get(scientific)
        if found is None:
            found = moved.get(row["ENGLISH NAME: AVILIST"].lower())
            if found is None or stem(found["IOC_15.2"]) != stem(scientific):
                continue
        if name := found["Portuguese (Portuguese)"]:
            names[scientific] = name[0].upper() + name[1:]
    return names


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    species = [row for row in read(sys.argv[1], AVILIST_SHA256) if row["RANK"] == "species"]
    names = portuguese(species, read(sys.argv[2], IOC_SHA256))
    text = io.StringIO()
    out = csv.writer(text, lineterminator="\n")
    out.writerow(COLUMNS)
    for row in species:
        scientific = row["SCIENTIFIC NAME"]
        out.writerow(
            (
                scientific,
                row["ENGLISH NAME: AVILIST"],
                american(row),
                names.get(scientific, ""),
                row["FAMILY"],
                row["ORDER"],
                row["SPECIES CODE CORNELL LAB"],
            )
        )
    OUTPUT.write_bytes(gzip.compress(text.getvalue().encode(), mtime=0))  # no date: same input, same file
    missing = [row for row in species if row["SCIENTIFIC NAME"] not in names]
    sys.stdout.reconfigure(encoding="utf-8")
    print(f"{len(species)} species, {len(names)} with a Portuguese name; without one:")
    for row in missing:
        print(f"  {row['SCIENTIFIC NAME']} ({row['ENGLISH NAME: AVILIST']})")


if __name__ == "__main__":
    main()
