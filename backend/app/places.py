"""Grouping photos into places: the stops where they were taken (plan 0013).

A place is a row of `locations`. A photo joins the user's nearest place within `RADIUS_M` of its position, or starts
a new one there, without a name until the user gives it one. A place stays where its first photo put it, so photos
added later never move it or regroup the others. A photo the user put in a place by hand stays there.
"""

from geoalchemy2 import WKTElement
from sqlalchemy import exists, func, select, update
from sqlalchemy.orm import Session

from app import regions
from app.db import visible
from app.models import Location, Photo, User

RADIUS_M = 1000
LOCK = 1  # the advisory lock's namespace; the second key is the user


def new(owner_id: int, name: str | None, lat: float, lon: float) -> Location:
    point = WKTElement(f"POINT({lon} {lat})", srid=4326)
    return Location(owner_id=owner_id, name=name, point=point, region_code=regions.code_at(lat, lon))


def assign(db: Session, photo: Photo, lat: float | None, lon: float | None, name: str | None = None) -> None:
    """Put `photo` in the place at its position; call this whenever the position is written. One the user chose stays.

    With a `name`, which needs a position, the photo goes to the place there even so: naming it says it belongs there.
    The place takes the name if it has none.

    Holds a lock on the user's places until the transaction ends, so two uploads from the same spot at the same time
    don't both start a place there: call it last, just before the commit."""
    if name is not None:
        photo.location_manual = False
    if photo.location_manual:
        return
    before = photo.location_id
    db.execute(select(func.pg_advisory_xact_lock(LOCK, photo.owner_id)))
    photo.location = _at(db, photo.owner_id, lat, lon) if lat is not None and lon is not None else None
    if name is not None and photo.location.name is None:
        photo.location.name = name
    db.flush()
    if before is not None and before != photo.location_id:
        drop_if_unused(db, before)


def _at(db: Session, owner_id: int, lat: float, lon: float) -> Location:
    here = func.ST_GeogFromText(f"SRID=4326;POINT({lon} {lat})")
    nearest = (
        select(Location)
        .where(Location.owner_id == owner_id, Location.deleted_at.is_(None))
        .where(func.ST_DWithin(Location.point, here, RADIUS_M))
        .order_by(func.ST_Distance(Location.point, here), Location.id)
        .limit(1)
    )
    place = db.scalar(nearest)
    if place is None:
        place = new(owner_id, None, lat, lon)
        db.add(place)
    return place


def drop_if_unused(db: Session, location_id: int) -> None:
    """Delete a place nobody named once its last photo has left, trashed photos included."""
    place = db.get(Location, location_id)
    if place.name is None and not db.scalar(select(exists().where(Photo.location_id == location_id))):
        db.delete(place)


def merge(db: Session, user: User, source_id: int, target_id: int) -> Location:
    """Move every photo of one place to another and delete the first: two places that are really one. Raises
    `LookupError` when the user has no such places, `ValueError` for a place merged into itself."""
    source, target = (visible(db, Location, i, owner=user) for i in (source_id, target_id))
    if source is None or target is None:
        raise LookupError("Location not found")
    if source.id == target.id:
        raise ValueError("A place cannot be merged into itself")
    # By hand from now on: their positions may be nearer another place, and a re-read must not move them back.
    values = {"location_id": target.id, "location_manual": True}
    db.execute(update(Photo).where(Photo.location_id == source.id).values(values))
    db.delete(source)
    db.commit()
    db.refresh(target)
    return target


def group(db: Session) -> int:
    """Give every photo with a position and no place one, oldest first; for photos from before places existed."""
    query = select(Photo).where(Photo.point.is_not(None), Photo.location_id.is_(None), Photo.location_manual.is_(False))
    photos = db.scalars(query.order_by(Photo.taken_at.asc().nulls_last(), Photo.id)).all()
    for photo in photos:
        assign(db, photo, photo.lat, photo.lon)
    db.commit()
    return len(photos)
