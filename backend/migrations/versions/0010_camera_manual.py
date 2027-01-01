"""photos.camera_manual: whether the user named the camera

Revision ID: 0010
Revises: 0009
"""

import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("photos", sa.Column("camera_manual", sa.Boolean(), server_default="false", nullable=False))


def downgrade():
    op.drop_column("photos", "camera_manual")
