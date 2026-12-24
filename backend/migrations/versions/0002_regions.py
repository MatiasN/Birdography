"""regions: the countries and regions photos are in

Revision ID: 0002
Revises: 0001

Creates `regions`, fills it from `app/data/regions.csv.gz` and works out the region of every photo with a position
(plan 0011). Later photos get theirs when their position is set (`app/regions.py`).
"""

from itertools import batched

import sqlalchemy as sa
from alembic import op
from geoalchemy2 import Geometry

from app.regions import read

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

# What app.regions.code_at does for one position, for the photos already there.
REGION_AT_POINT = """
UPDATE photos SET region_code = COALESCE(
    (SELECT code FROM regions WHERE ST_Covers(shape, point::geometry) ORDER BY code LIMIT 1),
    (SELECT code FROM regions
     WHERE shape && ST_Expand(point::geometry, 0.45 / GREATEST(COS(RADIANS(ST_Y(point::geometry))), 0.01), 0.45)
       AND ST_DWithin(shape::geography, point, 50000)
     ORDER BY ST_Distance(shape::geography, point), code LIMIT 1)
) WHERE point IS NOT NULL
"""


def upgrade():
    regions = op.create_table(
        "regions",
        sa.Column("code", sa.String(length=10), nullable=False),
        sa.Column("country_code", sa.String(length=10), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("continent", sa.String(length=20), nullable=True),
        sa.Column("shape", Geometry("MULTIPOLYGON", srid=4326, spatial_index=False), nullable=True),
        sa.ForeignKeyConstraint(["country_code"], ["regions.code"], name=op.f("fk_regions_country_code_regions")),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_regions")),
    )
    for rows in batched(read(), 200, strict=False):
        op.execute(regions.insert().values([_values(**row) for row in rows]))
    op.create_index(op.f("ix_regions_country_code"), "regions", ["country_code"], unique=False)
    op.create_index("ix_regions_shape", "regions", ["shape"], unique=False, postgresql_using="gist")

    op.add_column("photos", sa.Column("region_code", sa.String(length=10), nullable=True))
    op.create_foreign_key(op.f("fk_photos_region_code_regions"), "photos", "regions", ["region_code"], ["code"])
    op.create_index(op.f("ix_photos_region_code"), "photos", ["region_code"], unique=False)
    op.execute(REGION_AT_POINT)


def _values(code: str, name: str, continent: str, shape: str) -> dict:
    twkb = sa.func.ST_GeomFromTWKB(sa.func.decode(shape, "hex"))
    return {
        "code": code,
        "country_code": code.split("-")[0],
        "name": name,
        "continent": continent or None,
        "shape": sa.func.ST_SetSRID(twkb, 4326) if shape else None,
    }


def downgrade():
    op.drop_column("photos", "region_code")  # with its index and constraint
    op.drop_table("regions")
