"""What a user's photos add up to, for the profile page (plan 0018)."""

from collections import Counter

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import distinct, extract, func, select

from app.auth import CurrentUser
from app.db import DB
from app.models import Location, Photo
from app.photos import PhotoFilters, taken_by_species

router = APIRouter(prefix="/stats", tags=["stats"])


class Undated(BaseModel):
    photos: int
    species: int  # those with no dated photo


class YearOut(BaseModel):
    year: int
    photos: int
    new_species: int  # those whose first photo is of this year


class StatsOut(BaseModel):
    photos: int
    species: int
    places: int  # those with photos, named or not
    undated: Undated  # in the totals, but in no year
    years: list[YearOut]  # those with photos, newest first


@router.get("", response_model=StatsOut)
def stats(db: DB, user: CurrentUser):
    """The user's totals and years, counted as the Catalogue and the Species tab do: nothing in the trash, and the
    year on the camera's clock."""
    everything = PhotoFilters()
    year = extract("year", Photo.taken_at_local)
    by_year = everything.apply(select(year, func.count()), user).group_by(year)
    # By year, with None for what has no date.
    photos = {taken and int(taken): count for taken, count in db.execute(by_year)}
    species = Counter(s.first_day and s.first_day.year for s in taken_by_species(db, user, everything).values())
    places = db.scalar(
        everything.apply(select(func.count(distinct(Photo.location_id))), user)
        .join(Location, Location.id == Photo.location_id)
        .where(Location.deleted_at.is_(None))
    )
    return StatsOut(
        photos=sum(photos.values()),
        species=species.total(),
        places=places,
        undated=Undated(photos=photos.pop(None, 0), species=species[None]),
        years=[YearOut(year=y, photos=photos[y], new_species=species[y]) for y in sorted(photos, reverse=True)],
    )
