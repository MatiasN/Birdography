from datetime import datetime
from decimal import Decimal

from geoalchemy2 import Geography, Geometry, WKBElement
from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    Numeric,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    cast,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, column_property, mapped_column, relationship

from app import keywords

NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}

FILE_KINDS = ("original", "preview", "thumbnail")


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (CheckConstraint("species_name_language IN ('en', 'pt', 'sci')", name="species_name_language"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(320), unique=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    # Carried in every session token; bumping it (password change) invalidates all tokens issued before.
    session_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Which of a species' names is shown first everywhere; the other two follow as a second line.
    species_name_language: Mapped[str] = mapped_column(String(3), default="en", server_default="en")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Species(Base):
    __tablename__ = "species"

    id: Mapped[int] = mapped_column(primary_key=True)
    scientific_name: Mapped[str] = mapped_column(String(200), unique=True)
    name_en: Mapped[str | None] = mapped_column(String(200))
    # The American name, where it isn't `name_en`: "Gray Heron". Matched and searched, never shown.
    name_en_us: Mapped[str | None] = mapped_column(String(200))
    name_pt: Mapped[str | None] = mapped_column(String(200))
    family: Mapped[str | None] = mapped_column(String(200))
    order_name: Mapped[str | None] = mapped_column(String(100))
    ebird_code: Mapped[str | None] = mapped_column(String(16), unique=True)
    taxon_order: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), index=True)  # None: not in the species list
    # The names were typed by a user: loading the species list only fills in the missing one.
    names_manual: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AreaSpecies(Base):
    """The species usually found in an area, as `app/usual.py` last got them. The same for every account."""

    __tablename__ = "area_species"

    # "38.72,-9.14,25km,12" (12: month), "Europe", "PT" or "PT-11"
    area: Mapped[str] = mapped_column(String(100), primary_key=True)
    reports: Mapped[dict[str, int]] = mapped_column(JSONB)  # how many, by scientific name in lower case
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Location(Base):
    """A place where the user takes photos (a "stop"), made from their positions by `app/places.py` or by hand."""

    __tablename__ = "locations"
    __table_args__ = (Index("ix_locations_point", "point", postgresql_using="gist"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str | None] = mapped_column(String(200))  # None until the user names a place made from photos
    point: Mapped[WKBElement] = mapped_column(Geography("POINT", srid=4326, spatial_index=False))
    lat: Mapped[float] = column_property(func.ST_Y(cast(point, Geometry(srid=4326))))
    lon: Mapped[float] = column_property(func.ST_X(cast(point, Geometry(srid=4326))))
    region_code: Mapped[str | None] = mapped_column(ForeignKey("regions.code"))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    region: Mapped[Region | None] = relationship(lazy="joined")


class Region(Base):
    """A country, or a region of one (a district, state or province), under its eBird code. Filled by a migration
    from `regions.csv.gz`; the same for every account and never changed by the app."""

    __tablename__ = "regions"
    __table_args__ = (Index("ix_regions_shape", "shape", postgresql_using="gist"),)

    code: Mapped[str] = mapped_column(String(10), primary_key=True)  # "PT", "PT-11"
    country_code: Mapped[str] = mapped_column(ForeignKey("regions.code"), index=True)  # a country's is its own
    name: Mapped[str] = mapped_column(String(100))
    continent: Mapped[str | None] = mapped_column(String(20))  # countries only
    # Empty for a country whose regions have the shapes.
    shape: Mapped[WKBElement | None] = mapped_column(
        Geometry("MULTIPOLYGON", srid=4326, spatial_index=False), deferred=True
    )

    country: Mapped[Region] = relationship(remote_side=code, lazy="joined", join_depth=1)

    @property
    def country_name(self) -> str:
        return self.country.name

    @property
    def country_continent(self) -> str:
        return self.country.continent


class Town(Base):
    """A town or village to look for on the map. Filled by a migration from `towns.csv.gz`; the same for every account
    and never changed by the app."""

    __tablename__ = "towns"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    names: Mapped[str] = mapped_column(Text)  # all, its own first, as `db.normalize` writes them: "|lisbon|lisboa|"
    population: Mapped[int]
    lat: Mapped[float]
    lon: Mapped[float]


class Photo(Base):
    __tablename__ = "photos"
    __table_args__ = (Index("ix_photos_point", "point", postgresql_using="gist"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Best-effort instant: local time + offset when known, otherwise local time read as UTC.
    taken_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    # What the camera recorded, or what the user set; this is what the catalog shows and filters on.
    taken_at_local: Mapped[datetime | None] = mapped_column(DateTime(timezone=False))
    taken_offset_minutes: Mapped[int | None] = mapped_column(SmallInteger)
    taken_at_manual: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # False when the user gave only the day: it is then stored at 12:00, which no time zone moves to another day.
    taken_time_known: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    camera: Mapped[str | None] = mapped_column(String(200))  # brand and model, as shown
    camera_make: Mapped[str | None] = mapped_column(String(100))  # the brand: Nikon, Canon
    camera_model: Mapped[str | None] = mapped_column(String(200))  # without the brand: Z 8, EOS R5
    camera_manual: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")  # named by the user
    lens: Mapped[str | None] = mapped_column(String(200))
    iso: Mapped[int | None]
    shutter_seconds: Mapped[Decimal | None] = mapped_column(Numeric(10, 6))
    aperture: Mapped[Decimal | None] = mapped_column(Numeric(4, 1))
    focal_length_mm: Mapped[Decimal | None] = mapped_column(Numeric(6, 1))
    exif: Mapped[dict | None] = mapped_column(JSONB)
    # Where the photo was taken: from the camera's GPS, or chosen on a map by the user (point_manual).
    point: Mapped[WKBElement | None] = mapped_column(Geography("POINT", srid=4326, spatial_index=False))
    point_manual: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    lat: Mapped[float | None] = column_property(func.ST_Y(cast(point, Geometry(srid=4326))))
    lon: Mapped[float | None] = column_property(func.ST_X(cast(point, Geometry(srid=4326))))
    # The region at `point`, or the country where it has no regions; `exif.set_point` keeps the two together.
    region_code: Mapped[str | None] = mapped_column(ForeignKey("regions.code"), index=True)
    location_id: Mapped[int | None] = mapped_column(ForeignKey("locations.id", ondelete="SET NULL"), index=True)
    # The user put the photo in its place (or in none), so its position no longer decides.
    location_manual: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)

    location: Mapped[Location | None] = relationship(lazy="joined")
    region: Mapped[Region | None] = relationship(lazy="joined")
    files: Mapped[list[PhotoFile]] = relationship(
        back_populates="photo", cascade="all, delete-orphan", lazy="selectin", order_by="PhotoFile.kind"
    )
    species_links: Mapped[list[PhotoSpecies]] = relationship(
        cascade="all, delete-orphan", lazy="selectin", order_by="PhotoSpecies.position"
    )
    favourite_links: Mapped[list[SpeciesFavourite]] = relationship(viewonly=True, lazy="selectin")

    @property
    def species(self) -> list[Species]:
        """The linked species themselves, in order, skipping those currently in the trash."""
        return [link.species for link in self.species_links if link.species.deleted_at is None]

    @property
    def favourite_of(self) -> list[int]:
        """The ids of those of its species that this photo is the user's favourite of, in the same order."""
        chosen = {link.species_id for link in self.favourite_links}
        return [species.id for species in self.species if species.id in chosen]

    @property
    def active_location(self) -> Location | None:
        """The location, or None while it is in the trash."""
        return self.location if self.location is not None and self.location.deleted_at is None else None

    @property
    def active_location_id(self) -> int | None:
        return self.active_location and self.location_id

    @property
    def keywords(self) -> list[str]:
        """The keywords in the file that aren't the name of one of the photo's species."""
        names = {
            n.casefold() for s in self.species for n in (s.scientific_name, s.name_en, s.name_en_us, s.name_pt) if n
        }
        return [word for word in keywords.read(self.exif or {}) if word.casefold() not in names]

    def file(self, kind: str) -> PhotoFile | None:
        return next((f for f in self.files if f.kind == kind), None)


class PhotoFile(Base):
    __tablename__ = "photo_files"
    __table_args__ = (
        UniqueConstraint("photo_id", "kind", name="uq_photo_files_photo_id_kind"),
        CheckConstraint("kind IN ('original', 'preview', 'thumbnail')", name="kind"),
        # Duplicate detection only concerns originals: previews and thumbnails are derived deterministically,
        # so two different originals can legitimately share an identical derived file.
        Index("ix_photo_files_sha256_original", "sha256", unique=True, postgresql_where=text("kind = 'original'")),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    photo_id: Mapped[int] = mapped_column(ForeignKey("photos.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(10))
    path: Mapped[str] = mapped_column(String(500), unique=True)
    original_filename: Mapped[str | None] = mapped_column(String(255))
    mime_type: Mapped[str] = mapped_column(String(100))
    format: Mapped[str] = mapped_column(String(10))
    is_raw: Mapped[bool] = mapped_column(Boolean)
    size_bytes: Mapped[int] = mapped_column(BigInteger)
    sha256: Mapped[str] = mapped_column(String(64))
    width: Mapped[int | None]
    height: Mapped[int | None]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    photo: Mapped[Photo] = relationship(back_populates="files")

    @property
    def url(self) -> str:
        return f"/photos/{self.photo_id}/file?kind={self.kind}"


class PhotoSpecies(Base):
    __tablename__ = "photo_species"

    photo_id: Mapped[int] = mapped_column(ForeignKey("photos.id", ondelete="CASCADE"), primary_key=True)
    species_id: Mapped[int] = mapped_column(ForeignKey("species.id", ondelete="CASCADE"), primary_key=True, index=True)
    position: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")

    species: Mapped[Species] = relationship(lazy="joined")


class SpeciesFavourite(Base):
    """The photo a user chose as the picture of a species. It stays while the photo is in the trash or no longer shows
    the species, and counts again once that is undone."""

    __tablename__ = "species_favourites"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    species_id: Mapped[int] = mapped_column(ForeignKey("species.id", ondelete="CASCADE"), primary_key=True)
    photo_id: Mapped[int] = mapped_column(ForeignKey("photos.id", ondelete="CASCADE"), index=True)
