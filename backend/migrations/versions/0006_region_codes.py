"""region_codes: regions that had the code or the name of another

Revision ID: 0006
Revises: 0005

The map `regions` comes from has the codes of some regions mixed up (plan 0011 §1). Reads the countries that were
corrected again from `app/regions.csv.gz`, and gives the photos and places in them their region again.
"""

import sqlalchemy as sa
from alembic import op

from app.regions import read

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

COUNTRIES = ["AF", "AZ", "EC", "ER", "GY", "LV", "MN", "RS", "RU", "SD", "SI", "UZ", "VN"]

SAVE_REGION = """
INSERT INTO regions (code, country_code, name, continent, shape) VALUES (
    :code, :country, :name, NULLIF(:continent, ''),
    ST_SetSRID(ST_GeomFromTWKB(decode(NULLIF(:shape, ''), 'hex')), 4326)
) ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, shape = EXCLUDED.shape
"""
# The same as in 0002, for one table and the rows in these countries.
REGION_AT_POINT = """
UPDATE {table} SET region_code = COALESCE(
    (SELECT code FROM regions WHERE ST_Covers(shape, point::geometry) ORDER BY code LIMIT 1),
    (SELECT code FROM regions
     WHERE shape && ST_Expand(point::geometry, 0.45 / GREATEST(COS(RADIANS(ST_Y(point::geometry))), 0.01), 0.45)
       AND ST_DWithin(shape::geography, point, 50000)
     ORDER BY ST_Distance(shape::geography, point), code LIMIT 1)
) WHERE split_part(region_code, '-', 1) = ANY(:countries)
"""


def upgrade():
    db = op.get_bind()
    these = {"countries": COUNTRIES}
    rows = [row | {"country": row["code"][:2]} for row in read() if row["code"][:2] in COUNTRIES]
    # Without their shapes, the codes that are gone aren't found below.
    db.execute(sa.text("UPDATE regions SET shape = NULL WHERE country_code = ANY(:countries)"), these)
    db.execute(sa.text(SAVE_REGION), rows)
    for table in ("photos", "locations"):
        db.execute(sa.text(REGION_AT_POINT.format(table=table)), these)
    gone = sa.text("DELETE FROM regions WHERE country_code = ANY(:countries) AND code <> ALL(:codes)")
    db.execute(gone, these | {"codes": [row["code"] for row in rows]})
    # The checklists kept so far are of the region that had the code before.
    db.execute(sa.text("DELETE FROM area_species WHERE area ~ '^[A-Z]{2}-' AND left(area, 2) = ANY(:countries)"), these)


def downgrade():
    pass  # the codes were wrong before
