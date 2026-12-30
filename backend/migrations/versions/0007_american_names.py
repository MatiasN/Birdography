"""american_names: a species' American English name, where it isn't the English one

Revision ID: 0007
Revises: 0006

`import-species` fills it in.
"""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("species", sa.Column("name_en_us", sa.String(length=200), nullable=True))


def downgrade():
    op.drop_column("species", "name_en_us")
