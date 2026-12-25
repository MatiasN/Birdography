"""What was seen lately, from the eBird API (plans 0015 and 0016): an option for installs with their own key.

The key (`EBIRD_API_KEY`, free at https://ebird.org/api/keygen) is under eBird's terms: non-commercial use only. It goes
in a header, never in an address, so it can't end up in a log. Answers are kept in memory for a while, never in the
database: birds don't move that fast, and eBird asks its users not to burden the servers.
"""

import json
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime

from app.config import settings
from app.sources import SourceError, listed_name

RECENT = "https://api.ebird.org/v2/data/obs/geo/recent"
TIMEOUT = 20  # seconds
MAX_RADIUS_KM = 50  # eBird's own limits
MAX_DAYS = 30


@dataclass(frozen=True)
class Sighting:
    """The latest report of a species."""

    listed_name: str  # in the species list, in lower case
    scientific_name: str  # eBird's names for it
    name: str
    seen_on: date  # the observer's local date
    count: int | None  # None when only its presence was noted
    lat: float
    lon: float
    hotspot: str | None  # the hotspot's name; None at a private spot, whose name may be someone's address
    hotspot_id: str | None


class Cache:
    """The newest `size` answers, each for `seconds`. In memory: a restart starts over."""

    def __init__(self, seconds: float, size: int, clock: Callable[[], float] = time.monotonic):
        self.seconds = seconds
        self.size = size
        self.clock = clock
        self._entries: dict[tuple, tuple[float, list[Sighting]]] = {}
        self._lock = threading.Lock()

    def get(self, key: tuple) -> list[Sighting] | None:
        with self._lock:
            stored, value = self._entries.get(key, (0.0, None))
            return value if value is not None and self.clock() < stored + self.seconds else None

    def put(self, key: tuple, value: list[Sighting]) -> None:
        with self._lock:
            self._entries.pop(key, None)  # so that it counts as the newest
            self._entries[key] = (self.clock(), value)
            while len(self._entries) > self.size:
                del self._entries[next(iter(self._entries))]

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()


cache = Cache(seconds=30 * 60, size=200)


def recent(lat: float, lon: float, radius_km: int, days: int) -> list[Sighting]:
    """The latest sighting of every species reported within `radius_km` in the last `days`, newest first.

    The position is rounded to two decimals, about a kilometre: all eBird takes, and people standing near each other
    share an answer. Raises `SourceError`."""
    key = (round(lat, 2), round(lon, 2), radius_km, days)
    if (known := cache.get(key)) is not None:
        return known
    query = {"lat": key[0], "lng": key[1], "dist": radius_km, "back": days, "cat": "species", "sppLocale": "en_UK"}
    try:
        # One report per species of eBird's, and two of those can be one here: the first is the newest.
        found: dict[str, Sighting] = {}
        for row in _get(f"{RECENT}?{urllib.parse.urlencode(query)}"):
            sighting = _sighting(row)
            found.setdefault(sighting.listed_name, sighting)
    except (KeyError, TypeError, ValueError) as err:
        raise SourceError("eBird sent an answer Birdography doesn't understand") from err
    cache.put(key, list(found.values()))
    return list(found.values())


def _sighting(row: dict) -> Sighting:
    private = row["locationPrivate"]
    return Sighting(
        listed_name=listed_name(row["sciName"]),
        scientific_name=row["sciName"],
        name=row["comName"],
        seen_on=datetime.fromisoformat(row["obsDt"]).date(),  # "2026-12-24 08:30", or only the day
        count=row.get("howMany"),
        lat=row["lat"],
        lon=row["lng"],
        hotspot=None if private else row["locName"],
        hotspot_id=None if private else row["locId"],
    )


def _get(url: str):
    request = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "Birdography"})
    request.add_unredirected_header("X-eBirdApiToken", settings.ebird_api_key)
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            return json.load(response)
    except urllib.error.HTTPError as err:
        if err.code in (401, 403):
            raise SourceError("eBird refused this server's key: check EBIRD_API_KEY") from err
        raise SourceError(f"eBird answered with an error ({err.code}). Try again in a while") from err
    except (urllib.error.URLError, TimeoutError) as err:
        raise SourceError("eBird can't be reached right now. Try again in a while") from err
