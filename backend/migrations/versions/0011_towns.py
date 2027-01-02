"""towns: the towns and villages of the map's search

Revision ID: 0011
Revises: 0010

Creates `towns` and fills it from `app/towns.csv.gz` (plan 0020 §5).
"""

import json
from itertools import batched

import sqlalchemy as sa
from alembic import op

from app.towns import read

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

# `names` is written as app.db.normalize does, with a "|" around each name. JSON because a row of parameters for each
# of the 235,000 towns would take minutes.
FILL = """
INSERT INTO towns (name, names, population, lat, lon)
SELECT name, '|' || unaccent(lower(replace(concat_ws('|', name, NULLIF(other_names, '')), '-', ' '))) || '|',
       population, lat, lon
FROM json_to_recordset(CAST(:rows AS json))
    AS rows (name text, other_names text, population integer, lat float, lon float)
"""


def upgrade():
    op.create_table(
        "towns",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("names", sa.Text(), nullable=False),
        sa.Column("population", sa.Integer(), nullable=False),
        sa.Column("lat", sa.Float(), nullable=False),
        sa.Column("lon", sa.Float(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_towns")),
    )
    for rows in batched(read(), 20_000, strict=False):
        op.execute(sa.text(FILL).bindparams(rows=json.dumps(rows, ensure_ascii=False)))


def downgrade():
    op.drop_table("towns")
