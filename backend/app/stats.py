"""What a user's photos add up to, for the profile page (plan 0018)."""

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import distinct, func, select

from app.auth import CurrentUser
from app.db import DB
from app.models import Location, Photo
from app.photos import PhotoFilters, summary

router = APIRouter(prefix="/stats", tags=["stats"])


class StatsOut(BaseModel):
    photos: int
    species: int
    places: int  # those with photos, named or not


@router.get("", response_model=StatsOut)
def stats(db: DB, user: CurrentUser):
    """The user's totals, counted as the Catalogue and the Species tab do: nothing in the trash."""
    everything = PhotoFilters()
    totals = summary(db, user, everything)
    places = db.scalar(
        everything.apply(select(func.count(distinct(Photo.location_id))), user)
        .join(Location, Location.id == Photo.location_id)
        .where(Location.deleted_at.is_(None))
    )
    return StatsOut(photos=totals.photos, species=totals.species, places=places)
