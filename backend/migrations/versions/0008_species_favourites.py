"""species_favourites: the photo each user chose as the picture of a species

Revision ID: 0008
Revises: 0007
"""

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "species_favourites",
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("species_id", sa.Integer(), nullable=False),
        sa.Column("photo_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name="fk_species_favourites_user_id_users", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["species_id"], ["species.id"], name="fk_species_favourites_species_id_species", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["photo_id"], ["photos.id"], name="fk_species_favourites_photo_id_photos", ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id", "species_id", name="pk_species_favourites"),
    )
    op.create_index("ix_species_favourites_photo_id", "species_favourites", ["photo_id"])


def downgrade():
    op.drop_table("species_favourites")
