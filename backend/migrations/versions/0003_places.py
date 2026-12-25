"""places: photos grouped into the stops where they were taken

Revision ID: 0003
Revises: 0002

`locations` rows can now come from photos (plan 0013): without a name until the user gives one, and with their region.
`photos.location_manual` marks a place the user chose. Photos already there get their places with
`python -m app.cli group-photos`.
"""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column("locations", "name", existing_type=sa.String(length=200), nullable=True)
    op.add_column("locations", sa.Column("region_code", sa.String(length=10), nullable=True))
    op.create_foreign_key(op.f("fk_locations_region_code_regions"), "locations", "regions", ["region_code"], ["code"])
    op.add_column("photos", sa.Column("location_manual", sa.Boolean(), server_default="false", nullable=False))
    # Every link so far was made through the API, by hand.
    op.execute("UPDATE photos SET location_manual = true WHERE location_id IS NOT NULL")
    op.execute(
        "UPDATE locations l SET region_code = (SELECT code FROM regions "
        "WHERE ST_Covers(shape, l.point::geometry) ORDER BY code LIMIT 1)"
    )


def downgrade():
    op.drop_column("photos", "location_manual")
    op.drop_column("locations", "region_code")
    op.execute("UPDATE locations SET name = 'Unnamed place' WHERE name IS NULL")
    op.alter_column("locations", "name", existing_type=sa.String(length=200), nullable=False)
