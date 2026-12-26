from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import select

from app import places
from app.auth import CurrentUser
from app.db import DB, visible_or_404
from app.models import Location
from app.shapes import PlaceOut

router = APIRouter(prefix="/locations", tags=["locations"])
NOT_FOUND = "Location not found"
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class LocationIn(BaseModel):
    name: Name
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class LocationUpdate(BaseModel):
    name: Name


@router.get("", response_model=list[PlaceOut])
def list_locations(db: DB, user: CurrentUser):
    query = select(Location).where(Location.owner_id == user.id, Location.deleted_at.is_(None))
    return db.scalars(query.order_by(Location.name.asc().nulls_last(), Location.id)).all()


@router.get("/{location_id}", response_model=PlaceOut)
def get_location(location_id: int, db: DB, user: CurrentUser):
    return visible_or_404(db, Location, location_id, NOT_FOUND, owner=user)


@router.post("", response_model=PlaceOut, status_code=201)
def create_location(data: LocationIn, db: DB, user: CurrentUser):
    location = places.new(user.id, data.name, data.lat, data.lon)
    db.add(location)
    db.commit()
    db.refresh(location)
    return location


@router.patch("/{location_id}", response_model=PlaceOut)
def rename_location(location_id: int, data: LocationUpdate, db: DB, user: CurrentUser):
    location = visible_or_404(db, Location, location_id, NOT_FOUND, owner=user)
    location.name = data.name
    db.commit()
    return location


@router.post("/{location_id}/merge-into/{target_id}", response_model=PlaceOut)
def merge_locations(location_id: int, target_id: int, db: DB, user: CurrentUser):
    """Two places that are really one: the photos of the first move to `target`, and the first is deleted."""
    try:
        return places.merge(db, user, location_id, target_id)
    except LookupError as err:
        raise HTTPException(404, str(err)) from None
    except ValueError as err:
        raise HTTPException(400, str(err)) from None


@router.delete("/{location_id}", status_code=204)
def delete_location(location_id: int, db: DB, user: CurrentUser):
    """Move the location to the trash. Its photos appear unlinked until it is restored or purged."""
    location = visible_or_404(db, Location, location_id, NOT_FOUND, owner=user)
    location.deleted_at = datetime.now(UTC)
    db.commit()
