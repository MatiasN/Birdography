"""Where facts about birds in the wild come from (plan 0016 §5). Each source is one file."""

import csv
import functools
import http.client
import json
import urllib.error
import urllib.request
from collections.abc import Mapping
from pathlib import Path

NAMES = Path(__file__).parent / "ebird_names.csv"
TIMEOUT = 20  # seconds
NOTHING: Mapping = {}


class SourceError(Exception):
    """The source can't answer; the message says why, for the user."""


def fetch_json(source: str, url: str, *, headers: Mapping[str, str] = NOTHING, says: Mapping[int, str] = NOTHING):
    """What the address answers. `headers` aren't sent on to another server, so a key can be one. `says` has what the
    source means by its error codes; `source` is its name, for the other messages. Raises `SourceError` when there is no
    answer, and `ValueError` when it isn't JSON."""
    request = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "Birdography"})
    for name, value in headers.items():
        request.add_unredirected_header(name, value)
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            return json.load(response)
    except urllib.error.HTTPError as err:
        problem = says.get(err.code, f"{source} answered with an error ({err.code}). Try again in a while")
        raise SourceError(problem) from err
    except (OSError, http.client.HTTPException) as err:  # no connection, too slow, or cut off halfway
        raise SourceError(f"{source} can't be reached right now. Try again in a while") from err


def listed_name(ebird_name: str) -> str:
    """What the species list calls a species, by the scientific name eBird gives it; in lower case. Two of eBird's
    species can be one in the list."""
    name = ebird_name.lower()
    return _names().get(name, name)


@functools.cache
def _names() -> dict[str, str]:
    with NAMES.open(encoding="utf-8", newline="") as file:
        return {row["ebird_name"].lower(): row["scientific_name"].lower() for row in csv.DictReader(file)}
