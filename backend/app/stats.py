"""What a user's photos add up to, for the profile page (plan 0018)."""

from collections import Counter

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import distinct, extract, func, select
from sqlalchemy.orm import Session

from app.auth import CurrentUser
from app.db import DB
from app.models import Photo, PhotoSpecies, Species, User
from app.photos import PhotoFilters, taken_by_place, taken_by_species
from app.shapes import PlaceOut

router = APIRouter(prefix="/stats", tags=["stats"])
TOP_PLACES = 5


class Undated(BaseModel):
    photos: int
    species: int  # those with no dated photo


class YearOut(BaseModel):
    year: int
    photos: int
    new_species: int  # those whose first photo is of this year


class FamilyOut(BaseModel):
    family: str | None  # None for species without one, added by hand
    photos: int  # a photo of two herons counts once
    species: int


class TopPlaceOut(BaseModel):
    location: PlaceOut
    photos: int
    species: int


class StatsOut(BaseModel):
    photos: int
    species: int
    places: int  # those with photos, named or not
    undated: Undated  # in the totals, but in no year
    years: list[YearOut]  # those with photos, newest first
    families: list[FamilyOut]  # those with most species first, and the species without a family last
    top_places: list[TopPlaceOut]  # those with most photos, named or not


def _families(db: Session, user: User) -> list[FamilyOut]:
    photos = func.count(distinct(Photo.id))
    species = func.count(distinct(Species.id))
    query = (
        PhotoFilters()
        .apply(select(Species.family, photos, species), user)
        .join(PhotoSpecies, PhotoSpecies.photo_id == Photo.id)
        .join(Species, Species.id == PhotoSpecies.species_id)
        .where(Species.deleted_at.is_(None))
        .group_by(Species.family)
        .order_by(Species.family.is_(None), species.desc(), photos.desc(), Species.family)
    )
    return [FamilyOut(family=family, photos=p, species=s) for family, p, s in db.execute(query)]


@router.get("", response_model=StatsOut)
def stats(db: DB, user: CurrentUser):
    """The user's totals, years, families and top places, counted as the Catalogue and the Species tab do: nothing in
    the trash, and the year on the camera's clock."""
    everything = PhotoFilters()
    year = extract("year", Photo.taken_at_local)
    by_year = everything.apply(select(year, func.count()), user).group_by(year)
    # By year, with None for what has no date.
    photos = {taken and int(taken): count for taken, count in db.execute(by_year)}
    species = Counter(s.first_day and s.first_day.year for s in taken_by_species(db, user, everything).values())
    places = taken_by_place(db, user, everything)
    # With as many photos, the latest visited stays first.
    top = sorted(places, key=lambda place: place["photos"], reverse=True)[:TOP_PLACES]
    return StatsOut(
        photos=sum(photos.values()),
        species=species.total(),
        places=len(places),
        undated=Undated(photos=photos.pop(None, 0), species=species[None]),
        years=[YearOut(year=y, photos=photos[y], new_species=species[y]) for y in sorted(photos, reverse=True)],
        families=_families(db, user),
        top_places=top,
    )
