"""photos.taken_time_known: whether the time of the date is known, or only the day

Revision ID: 0009
Revises: 0008
"""

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("photos", sa.Column("taken_time_known", sa.Boolean(), server_default="true", nullable=False))


def downgrade():
    op.drop_column("photos", "taken_time_known")
