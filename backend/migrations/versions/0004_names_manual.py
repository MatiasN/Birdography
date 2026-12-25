"""species.names_manual: the names were typed by hand

Revision ID: 0004
Revises: 0003

The species list replaces the names of an earlier import and keeps the ones users typed (plan 0016 §4), so it has to
tell them apart. Until now every import gave its species an eBird code, and the app never asked for one.
"""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("species", sa.Column("names_manual", sa.Boolean(), server_default="false", nullable=False))
    op.execute("UPDATE species SET names_manual = true WHERE ebird_code IS NULL")


def downgrade():
    op.drop_column("species", "names_manual")
