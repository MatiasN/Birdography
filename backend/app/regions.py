"""The country and region a photo was taken in, worked out from its position (plan 0011).

Regions carry eBird's codes: "PT" for a country, "PT-11" for a region of it. Their shapes come with the app, in
`data/regions.csv.gz` (built by `scripts/build_regions.py`), and a migration copies them into the `regions` table,
so finding a photo's region needs no internet connection.
"""

import csv
import gzip
import math
from pathlib import Path

from geoalchemy2 import Geography
from sqlalchemy import cast, func, select

from app.models import Region

DATA = Path(__file__).parent / "data" / "regions.csv.gz"
# A position outside every shape gets the nearest region up to this far: beaches and islets the map leaves out, and
# boat trips along the coast. Further out, a photo has no region.
NEAREST_KM = 50
KM_PER_DEGREE = 111  # of latitude


def read() -> list[dict]:
    """The rows of the data file, countries first: code, name, continent (countries only) and shape (TWKB in hex;
    empty for a country whose regions have the shapes)."""
    csv.field_size_limit(2**31 - 1)  # one shape is far longer than csv's default limit of 128 KB
    with gzip.open(DATA, "rt", encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


def code_at(lat: float, lon: float):
    """SQL for the code of the region at a position (the country's where it has no regions), to assign to
    `Photo.region_code`: the shape that holds it, else the nearest one within `NEAREST_KM`, else NULL."""
    point = func.ST_SetSRID(func.ST_MakePoint(lon, lat), 4326)
    inside = select(Region.code).where(func.ST_Covers(Region.shape, point)).order_by(Region.code).limit(1)
    # A box in degrees first, because it can use the index; then the real distance.
    height = NEAREST_KM / KM_PER_DEGREE
    width = min(height / max(math.cos(math.radians(lat)), 1e-6), 180)
    shape, here = cast(Region.shape, Geography), cast(point, Geography)
    nearest = (
        select(Region.code)
        .where(Region.shape.op("&&")(func.ST_Expand(point, width, height)))
        .where(func.ST_DWithin(shape, here, NEAREST_KM * 1000))
        .order_by(func.ST_Distance(shape, here), Region.code)
        .limit(1)
    )
    return func.coalesce(inside.scalar_subquery(), nearest.scalar_subquery())
