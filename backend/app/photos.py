from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Header, HTTPException, Query, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator
from sqlalchemy import delete, distinct, func, select
from sqlalchemy.dialects.postgresql import aggregate_order_by, insert
from sqlalchemy.orm import Session, aliased

from app import derivatives, exif, filetypes, places, storage
from app.auth import CurrentUser
from app.db import DB, visible, visible_or_404
from app.ingest import Rejected, ingest
from app.models import FILE_KINDS, Location, Photo, PhotoFile, PhotoSpecies, Region, Species, SpeciesFavourite, User
from app.shapes import PlaceBrief, PlaceName, PlaceOut, RegionOut, SpeciesBrief

router = APIRouter(prefix="/photos", tags=["photos"])
# A stored file never changes, so a browser needn't ask for it again. `private`: only the user's own browser keeps it.
KEEP = "private, max-age=31536000, immutable"
ASK_AGAIN = "private, no-cache"  # kept, but only used after a 304


class FileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    kind: str
    url: str
    format: str
    is_raw: bool
    size_bytes: int
    width: int | None
    height: int | None


class PhotoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    uploaded_at: datetime
    taken_at: datetime | None
    taken_at_local: datetime | None
    taken_offset_minutes: int | None
    taken_at_manual: bool
    taken_time_known: bool  # false when only the day is known: `taken_at_local` then says 12:00
    camera: str | None
    camera_make: str | None
    camera_model: str | None
    camera_manual: bool
    lens: str | None
    iso: int | None
    shutter_seconds: float | None
    aperture: float | None
    focal_length_mm: float | None
    lat: float | None
    lon: float | None
    point_manual: bool
    region: RegionOut | None  # None without a position, and out at sea
    species: list[SpeciesBrief]  # in the order given, skipping species in the trash
    favourite_of: list[int]  # the ids of those in `species` that this photo is the chosen picture of
    keywords: list[str]  # as an editor saved them into the file, without those that name one of `species`
    location_id: int | None = Field(validation_alias="active_location_id")
    location: PlaceBrief | None = Field(validation_alias="active_location")
    files: list[FileOut]


Make = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Model = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class PhotoUpdate(BaseModel):
    species_ids: list[int] | None = None
    location_id: int | None = None
    # A naive value is the camera's local time; an offset-aware value also sets taken_offset_minutes.
    # Explicit null reverts to the EXIF date.
    taken_at_local: datetime | None = None
    # False with a `taken_at_local` of which only the day counts.
    taken_time_known: bool = True
    # The camera, in its brand, its model or both; always sent together. Two nulls revert to what the file says.
    camera_make: Make | None = None
    camera_model: Model | None = None
    # Where the photo was taken, chosen on a map. Both or neither; explicit nulls revert to the camera's GPS.
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)
    # A name for the place at `lat` and `lon`, new or not named yet; one that has a name keeps it.
    place_name: PlaceName | None = None

    @field_validator("taken_at_local")
    @classmethod
    def _possible(cls, value: datetime | None) -> datetime | None:
        if value is not None and value.year not in exif.YEARS:
            raise ValueError(f"The year must be between {exif.YEARS[0]} and {exif.YEARS[-1]}")
        return value

    @model_validator(mode="after")
    def _coordinates_go_together(self):
        if ("lat" in self.model_fields_set) != ("lon" in self.model_fields_set) or (self.lat is None) != (
            self.lon is None
        ):
            raise ValueError("lat and lon go together")
        if self.place_name is not None and (self.lat is None or "location_id" in self.model_fields_set):
            raise ValueError("place_name goes with lat and lon, and without location_id")
        if ("camera_make" in self.model_fields_set) != ("camera_model" in self.model_fields_set):
            raise ValueError("camera_make and camera_model go together")
        if "taken_time_known" in self.model_fields_set and self.taken_at_local is None:
            raise ValueError("taken_time_known goes with taken_at_local")
        return self


@router.post(
    "",
    response_model=PhotoOut,
    status_code=201,
    responses={409: {"description": "Already uploaded; `photo_id` is the user's own copy, when it isn't trashed"}},
)
def upload(
    file: UploadFile,
    background: BackgroundTasks,
    db: DB,
    user: CurrentUser,
    species_ids: Annotated[list[int] | None, Form()] = None,
    companion: Annotated[UploadFile | None, File()] = None,
    lat: Annotated[float | None, Form(ge=-90, le=90)] = None,
    lon: Annotated[float | None, Form(ge=-180, le=180)] = None,
    place_name: Annotated[PlaceName | None, Form()] = None,
):
    """Store one photo, with its species if given, else those named by the keywords in the file. The type comes from
    the content; the client's file name is only kept for display. Unknown species are refused before anything is
    stored.

    `companion` is the camera's JPEG of a RAW+JPEG pair: it becomes the photo's preview, with its metadata
    dropped. The Upload tab checks that the two are the same shot before sending them and lets the user choose;
    the server checks again and only logs a mismatch, storing the pair as sent.

    `lat` and `lon`, both or neither, are where the user says it was taken, instead of the camera's GPS;
    `place_name` names the place there, as in `PATCH /photos/{id}`.
    """
    if (lat is None) != (lon is None):
        raise HTTPException(422, "lat and lon go together")
    if place_name is not None and lat is None:
        raise HTTPException(422, "place_name goes with lat and lon")
    links = species_links(db, species_ids or [])
    try:
        stored = ingest(
            db,
            user,
            file.file,
            file.filename,
            links,
            companion=companion.file if companion else None,
            companion_name=companion.filename if companion else None,
            position=None if lat is None else (lat, lon),
            place_name=place_name,
        )
    except Rejected as err:
        if err.photo_id is not None:
            return JSONResponse({"detail": err.detail, "photo_id": err.photo_id}, status_code=err.status)
        raise HTTPException(err.status, err.detail) from None
    if not stored.inline:
        background.add_task(derivatives.process, stored.photo.id)
    return stored.photo


def species_links(db: Session, ids: list[int]) -> list[PhotoSpecies]:
    """Links to these species in this order, duplicates dropped; 400 if one is unknown or trashed."""
    ids = list(dict.fromkeys(ids))
    found = set(db.scalars(select(Species.id).where(Species.id.in_(ids), Species.deleted_at.is_(None))))
    if found != set(ids):
        raise HTTPException(400, "Unknown species")
    return [PhotoSpecies(species_id=sid, position=i) for i, sid in enumerate(ids)]


@dataclass
class PhotoFilters:
    """The filters shared by the photo list and the map points."""

    # Photos with any of these species (`?species_id=1&species_id=4`).
    species_id: Annotated[list[int] | None, Query()] = None
    camera_make: str | None = None  # the brand, as in /photos/cameras: "Nikon"
    camera_model: str | None = None  # without the brand: "Z 8"
    has_camera: bool | None = None  # with a known camera (true) or without (false)
    # The day on the camera's clock (taken_at_local), both days included: what the Catalogue's date filter uses.
    date_from: date | None = None
    date_to: date | None = None
    dated: bool | None = None  # with a date (true) or without (false)
    located: bool | None = None  # with a position (true) or without (false)
    location_id: int | None = None  # a place, as in /photos/locations
    region: str | None = None  # a region ("PT-11"), a country with all its regions ("PT"), or a continent ("Europe")

    def apply(self, query, user: User):
        query = query.where(Photo.owner_id == user.id, Photo.deleted_at.is_(None))
        if self.species_id:
            query = query.where(Photo.species_links.any(PhotoSpecies.species_id.in_(self.species_id)))
        if self.camera_make:
            query = query.where(Photo.camera_make == self.camera_make)
        if self.camera_model:
            query = query.where(Photo.camera_model == self.camera_model)
        if self.has_camera is not None:
            query = query.where(Photo.camera.is_not(None) if self.has_camera else Photo.camera.is_(None))
        if self.date_from:
            query = query.where(Photo.taken_at_local >= datetime.combine(self.date_from, datetime.min.time()))
        if self.date_to:
            query = query.where(Photo.taken_at_local <= datetime.combine(self.date_to, datetime.max.time()))
        if self.dated is not None:
            query = query.where(Photo.taken_at_local.is_not(None) if self.dated else Photo.taken_at_local.is_(None))
        if self.located is not None:
            query = query.where(Photo.point.is_not(None) if self.located else Photo.point.is_(None))
        if self.location_id is not None:
            query = query.where(Photo.location_id == self.location_id)
        if self.region:
            inside = Photo.region_code.startswith(f"{self.region}-", autoescape=True)
            countries = select(Region.code).where(Region.continent == self.region)
            on_continent = Photo.region_code.in_(select(Region.code).where(Region.country_code.in_(countries)))
            query = query.where((Photo.region_code == self.region) | inside | on_continent)
        return query


Filters = Annotated[PhotoFilters, Depends()]
Limit = Annotated[int, Query(ge=0, le=200)]
Offset = Annotated[int, Query(ge=0)]


class PointOut(BaseModel):
    id: int
    lat: float
    lon: float


@router.get("", response_model=list[PhotoOut])
def list_photos(db: DB, user: CurrentUser, filters: Filters, limit: Limit = 50, offset: Offset = 0):
    query = filters.apply(select(Photo), user).order_by(Photo.taken_at.desc().nulls_last(), Photo.id.desc())
    return db.scalars(query.limit(limit).offset(offset)).all()


@router.get("/points", response_model=list[PointOut])
def list_points(db: DB, user: CurrentUser, filters: Filters):
    """Every located photo, as only its id and position, for the map to cluster. No limit: about 40 bytes a photo
    as JSON, so even 50 000 photos are ~2 MB before compression. Newest first, like the list."""
    query = filters.apply(select(Photo.id, Photo.lat, Photo.lon), user).where(Photo.point.is_not(None))
    query = query.order_by(Photo.taken_at.desc().nulls_last(), Photo.id.desc())
    return [PointOut(id=row.id, lat=row.lat, lon=row.lon) for row in db.execute(query)]


class SummaryOut(BaseModel):
    photos: int
    species: int


@router.get("/summary", response_model=SummaryOut)
def summary(db: DB, user: CurrentUser, filters: Filters):
    """How many photos the filters match, and how many species they show (trashed species not counted)."""
    photos = db.scalar(filters.apply(select(func.count(Photo.id)), user))
    matching = filters.apply(select(Photo.id), user).subquery()
    species = db.scalar(
        select(func.count(distinct(PhotoSpecies.species_id)))
        .join(Species)
        .where(PhotoSpecies.photo_id.in_(select(matching.c.id)), Species.deleted_at.is_(None))
    )
    return SummaryOut(photos=photos, species=species)


class CameraOut(BaseModel):
    make: str | None
    model: str | None
    photos: int


@router.get("/cameras", response_model=list[CameraOut])
def list_cameras(db: DB, user: CurrentUser):
    """The user's cameras, as brand and model, most used first: the options of the camera filter."""
    count = func.count(Photo.id)
    query = (
        select(Photo.camera_make, Photo.camera_model, count)
        .where(Photo.owner_id == user.id, Photo.deleted_at.is_(None))
        .where(Photo.camera_make.is_not(None) | Photo.camera_model.is_not(None))
        .group_by(Photo.camera_make, Photo.camera_model)
        .order_by(count.desc(), Photo.camera_make, Photo.camera_model)
    )
    return [CameraOut(make=make, model=model, photos=n) for make, model, n in db.execute(query)]


def _newest(photo):
    """In a query grouping photos: the id of each group's newest one, in the order of the photo list."""
    return func.array_agg(aggregate_order_by(photo.id, photo.taken_at.desc().nulls_last(), photo.id.desc()))[1]


@dataclass(frozen=True)
class Taken:
    """The user's photos of a species."""

    species: Species | None = None
    photos: int = 0
    cover_photo_id: int | None = None  # the favourite, else the newest one
    # The first and the last day it was photographed, on the camera's clock; None when no photo has a date.
    first_day: date | None = None
    last_day: date | None = None


NONE_TAKEN = Taken()


def taken_by_species(db: Session, user: User, filters: PhotoFilters) -> dict[int, Taken]:
    """The species the matching photos show, by id and in taxonomic order. A photo of two species counts for both.
    The favourite is a species' cover only when it is one of the matching photos."""
    photo = aliased(Photo, filters.apply(select(Photo), user).subquery())
    favourite = func.max(photo.id).filter(photo.id == SpeciesFavourite.photo_id)
    counts = (
        select(
            PhotoSpecies.species_id,
            func.count().label("photos"),
            func.coalesce(favourite, _newest(photo)).label("cover_photo_id"),
            func.min(photo.taken_at_local).label("first"),
            func.max(photo.taken_at_local).label("last"),
        )
        .join(photo, photo.id == PhotoSpecies.photo_id)
        .outerjoin(
            SpeciesFavourite,
            (SpeciesFavourite.species_id == PhotoSpecies.species_id) & (SpeciesFavourite.user_id == user.id),
        )
        .group_by(PhotoSpecies.species_id)
        .subquery()
    )
    query = (
        select(Species, counts)
        .join(counts, counts.c.species_id == Species.id)
        .where(Species.deleted_at.is_(None))
        .order_by(Species.taxon_order.asc().nulls_last(), Species.scientific_name)
    )
    return {
        row.Species.id: Taken(
            species=row.Species,
            photos=row.photos,
            cover_photo_id=row.cover_photo_id,
            first_day=row.first and row.first.date(),
            last_day=row.last and row.last.date(),
        )
        for row in db.execute(query)
    }


class SpeciesCount(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    species: SpeciesBrief
    photos: int
    cover_photo_id: int  # the favourite when it is among them, else the newest one
    # The first and the last day it was photographed, on the camera's clock; None when no photo has a date.
    first_day: date | None
    last_day: date | None


@router.get("/species", response_model=list[SpeciesCount])
def list_photographed_species(db: DB, user: CurrentUser, filters: Filters):
    """The species the matching photos show, in taxonomic order, with how many photos each has and when. A photo of
    two species counts for both, so `?species_id=4` also lists the species photographed together with it."""
    return list(taken_by_species(db, user, filters).values())


class PlaceCount(BaseModel):
    location: PlaceOut
    photos: int
    species: int
    cover_photo_id: int  # the newest one
    first_day: date | None  # as in SpeciesCount
    last_day: date | None


def taken_by_place(db: Session, user: User, filters: PhotoFilters) -> list[dict]:
    """The places of the matching photos, the latest visited first, each with the fields of `PlaceCount`."""
    photo = aliased(Photo, filters.apply(select(Photo), user).subquery())
    counts = (
        select(
            photo.location_id,
            func.count().label("photos"),
            _newest(photo).label("cover_photo_id"),
            func.min(photo.taken_at_local).label("first"),
            func.max(photo.taken_at_local).label("last"),
        )
        .group_by(photo.location_id)
        .subquery()
    )
    species = (
        select(photo.location_id, func.count(distinct(Species.id)).label("species"))
        .join(PhotoSpecies, PhotoSpecies.photo_id == photo.id)
        .join(Species, (Species.id == PhotoSpecies.species_id) & Species.deleted_at.is_(None))
        .group_by(photo.location_id)
        .subquery()
    )
    query = (
        select(Location, counts, func.coalesce(species.c.species, 0).label("species"))
        .join(counts, counts.c.location_id == Location.id)
        .outerjoin(species, species.c.location_id == Location.id)
        .where(Location.deleted_at.is_(None))
        .order_by(counts.c.last.desc().nulls_last(), Location.id.desc())
    )
    return [
        {
            "location": row.Location,
            "photos": row.photos,
            "species": row.species,
            "cover_photo_id": row.cover_photo_id,
            "first_day": row.first and row.first.date(),
            "last_day": row.last and row.last.date(),
        }
        for row in db.execute(query)
    ]


@router.get("/locations", response_model=list[PlaceCount])
def list_photographed_places(db: DB, user: CurrentUser, filters: Filters):
    """The places the matching photos were taken at, the latest visited first, with how many photos and species each
    has. Photos without a place are left out."""
    return taken_by_place(db, user, filters)


class RegionCount(BaseModel):
    region: RegionOut
    photos: int


@router.get("/regions", response_model=list[RegionCount])
def list_regions(db: DB, user: CurrentUser, filters: Filters):
    """The regions the matching photos were taken in, by continent, country and name. Without filters these are the
    options of the region filter."""
    counts = (
        filters.apply(select(Photo.region_code, func.count().label("photos")), user)
        .group_by(Photo.region_code)
        .subquery()
    )
    country = aliased(Region)
    query = (
        select(Region, counts.c.photos)
        .join(counts, counts.c.region_code == Region.code)
        .join(country, country.code == Region.country_code)
        .order_by(country.continent, func.unaccent(country.name), func.unaccent(Region.name))
    )
    return [{"region": region, "photos": photos} for region, photos in db.execute(query)]


@router.get("/{photo_id}", response_model=PhotoOut)
def get_photo(photo_id: int, db: DB, user: CurrentUser):
    return _get(db, user, photo_id)


@router.patch("/{photo_id}", response_model=PhotoOut)
def update_photo(photo_id: int, data: PhotoUpdate, db: DB, user: CurrentUser):
    photo = _get(db, user, photo_id)
    changes = data.model_dump(exclude_unset=True)

    if "location_id" in changes:
        if changes["location_id"] is not None and not visible(db, Location, changes["location_id"], owner=user):
            raise HTTPException(400, "Unknown location")
        before, photo.location_id = photo.location_id, changes["location_id"]
        photo.location_manual = True
        if before is not None and before != photo.location_id:
            db.flush()
            places.drop_if_unused(db, before)

    if "species_ids" in changes:
        photo.species_links = species_links(db, changes["species_ids"] or [])

    if "camera_make" in changes:
        make, model = changes["camera_make"], changes["camera_model"]
        by_user = bool(make or model)
        exif.set_camera(photo, exif.camera(make, model) if by_user else exif.parse(photo.exif or {}), manual=by_user)

    before = position = (photo.lat, photo.lon) if photo.lat is not None else None
    if "lat" in changes:
        by_hand = changes["lat"] is not None
        spot = changes if by_hand else exif.parse(photo.exif or {})  # else back to the camera's GPS
        exif.set_point(photo, spot["lat"], spot["lon"], manual=by_hand)
        position = (spot["lat"], spot["lon"]) if spot["lat"] is not None else None

    if "taken_at_local" in changes:
        _set_taken_at(photo, changes["taken_at_local"], data.taken_time_known, position)
    elif "lat" in changes and photo.taken_at_manual:
        _follow_position(photo, before, position)
    elif "lat" in changes:
        exif.set_taken(photo, exif.parse(photo.exif or {}, position))  # the offset may follow the position

    if "lat" in changes:
        db.flush()
        db.refresh(photo, ["lat", "lon"])
        places.assign(db, photo, photo.lat, photo.lon, data.place_name)

    db.commit()
    db.refresh(photo)
    return photo


@router.put("/{photo_id}/favourite/{species_id}", response_model=PhotoOut)
def set_favourite(photo_id: int, species_id: int, db: DB, user: CurrentUser):
    """Make the photo the user's picture of one of its species, instead of the one chosen before."""
    photo = _get(db, user, photo_id)
    if species_id not in [species.id for species in photo.species]:
        raise HTTPException(400, "The photo doesn't show that species")
    chosen = insert(SpeciesFavourite).values(user_id=user.id, species_id=species_id, photo_id=photo.id)
    db.execute(chosen.on_conflict_do_update(index_elements=["user_id", "species_id"], set_={"photo_id": photo.id}))
    db.commit()
    db.refresh(photo)
    return photo


@router.delete("/{photo_id}/favourite/{species_id}", response_model=PhotoOut)
def unset_favourite(photo_id: int, species_id: int, db: DB, user: CurrentUser):
    """Back to the newest photo of the species. Nothing happens if this one wasn't the favourite."""
    photo = _get(db, user, photo_id)
    db.execute(
        delete(SpeciesFavourite).where(
            SpeciesFavourite.user_id == user.id,
            SpeciesFavourite.species_id == species_id,
            SpeciesFavourite.photo_id == photo.id,
        )
    )
    db.commit()
    db.refresh(photo)
    return photo


@router.delete("/{photo_id}", status_code=204)
def delete_photo(photo_id: int, db: DB, user: CurrentUser):
    """Move the photo to the trash; it is purged after the retention period."""
    photo = _get(db, user, photo_id)
    photo.deleted_at = datetime.now(UTC)
    db.commit()


@router.get("/{photo_id}/file", responses={304: {"description": "The browser's copy is still good"}})
def get_file(
    photo_id: int,
    db: DB,
    user: CurrentUser,
    kind: Literal["original", "preview", "thumbnail"] = "preview",
    if_none_match: Annotated[str | None, Header()] = None,
):
    """Serve a stored file. Preview and thumbnail fall back to the original when absent.

    Browsers keep previews and thumbnails for up to a year. `Vary` is meant to tie their copy to the login, but Chrome
    ignores it for cookies, so a file that is made again needs a new address (`THUMBNAIL_VERSION` in api.ts)."""
    photo = _get(db, user, photo_id)
    chain = FILE_KINDS[FILE_KINDS.index(kind) :: -1]  # requested kind, then larger ones down to the original
    file = next((f for k in chain if (f := photo.file(k))), None)
    if not file or not storage.path(file.path).exists():
        raise HTTPException(404, "File missing")
    headers = {
        "ETag": f'"{file.sha256}"',
        "Cache-Control": KEEP if _is_final(photo, file, kind) else ASK_AGAIN,
        "Vary": "Cookie, Authorization",
    }
    known = [tag.strip().removeprefix("W/") for tag in (if_none_match or "").split(",")]
    if headers["ETag"] in known or "*" in known:
        return Response(status_code=304, headers=headers)
    return FileResponse(storage.path(file.path), media_type=file.mime_type, headers=headers)


def _is_final(photo: Photo, file: PhotoFile, kind: str) -> bool:
    """Whether `file` is what a preview or thumbnail address will always serve, and not a stand-in for a file still
    being made, or one `backfill-derivatives` will replace. Originals are downloads, too large to keep."""
    if kind == "original":
        return False
    if file.kind == kind:
        return kind != "thumbnail" or not derivatives.is_outdated(photo)
    # A format browsers can show never gets a preview: the original is it.
    ftype = filetypes.TYPES.get(file.format)
    return kind == "preview" and ftype is not None and ftype.browser_viewable


def _set_taken_at(photo: Photo, value: datetime | None, time_known: bool, position: exif.Position | None) -> None:
    if value is None:
        exif.set_taken(photo, exif.parse(photo.exif or {}, position))
        return
    if not time_known:
        value = value.replace(hour=12, minute=0, second=0, microsecond=0)
    if value.tzinfo is not None:
        photo.taken_offset_minutes = int(value.utcoffset().total_seconds() // 60)
        value = value.replace(tzinfo=None)
    elif (offset := exif.offset_at(photo.exif or {}, value, position)) is not None:
        photo.taken_offset_minutes = offset
    photo.taken_time_known = time_known
    photo.taken_at_local = value
    photo.taken_at = exif.instant(value, photo.taken_offset_minutes)
    photo.taken_at_manual = True


def _follow_position(photo: Photo, before: exif.Position | None, after: exif.Position | None) -> None:
    """The time zone of a date set by hand, once the photo has another position. It stays when it isn't the one of the
    position before: then it was given with the date."""
    tags, local = photo.exif or {}, photo.taken_at_local
    if photo.taken_offset_minutes in (None, exif.offset_at(tags, local, before)):
        photo.taken_offset_minutes = exif.offset_at(tags, local, after)
        photo.taken_at = exif.instant(local, photo.taken_offset_minutes)


def _get(db: Session, user: User, photo_id: int) -> Photo:
    return visible_or_404(db, Photo, photo_id, "Photo not found", owner=user)
