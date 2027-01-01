"""The species of a continent, a country or a region of one, from ten years of reports, and which of them the user
photographed there (plan 0016 §6)."""

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import or_, select
from sqlalchemy.orm import aliased

from app import usual
from app.auth import CurrentUser
from app.db import DB, contains, normalize, starts_with
from app.models import Region
from app.photos import NONE_TAKEN, PhotoFilters, taken_by_species
from app.shapes import RegionOut, SpeciesBrief
from app.sources import SourceError
from app.species import by_scientific_name

router = APIRouter(prefix="/checklists", tags=["checklists"])
# A rarity is reported less than both. The share alone would make rarities of half of Brazil's species, where the
# records are many; the number alone, of most species of a country few people report from.
RARE_SHARE = 1 / 10_000
RARE_REPORTS = 500  # in ten years
# Lower for a continent, or the birds of a small part of it would be rarities, such as Madeira's petrels in Europe
RARE_REPORTS_CONTINENT = 100
FOUND = 30  # how many countries and regions a search gives


class ChecklistSpecies(BaseModel):
    species: SpeciesBrief
    rare: bool  # hardly ever reported there, so not one to count as missing
    photos: int  # how many the user took of it there; 0 is a species still to photograph
    cover_photo_id: int | None  # the favourite if taken there, else the newest one


class Checklist(BaseModel):
    continent: str
    region: RegionOut | None  # None for the checklist of the whole continent
    species: list[ChecklistSpecies]  # in taxonomic order
    unlisted: int  # species reported there that the species list doesn't have


@router.get("", response_model=list[RegionOut])
def find_areas(db: DB, user: CurrentUser, q: str = Query(min_length=2, max_length=100)):
    """The countries and regions with a checklist, by their name or their country's: countries first, then the names
    that start with `q`."""
    text = q.strip()
    country = aliased(Region)
    return db.scalars(
        select(Region)
        .join(country, country.code == Region.country_code)
        .where(or_(contains(Region.name, text), contains(country.name, text)))
        .order_by((Region.code == Region.country_code).desc())
        .order_by(starts_with(Region.name, text).desc(), contains(Region.name, text).desc())
        .order_by(normalize(Region.name), normalize(country.name))
        .limit(FOUND)
    )


@router.get(
    "/{region}",
    response_model=Checklist,
    responses={502: {"description": "GBIF can't answer; `detail` says why"}},
)
def checklist(region: str, db: DB, user: CurrentUser):
    """The species of a continent ("Europe"), a country ("PT") or a region of one ("PT-11"), with the user's photos
    taken there. A species photographed there that was never reported is in it too, as a rarity. GBIF gets the countries
    and the region, and nothing about the user."""
    area = db.get(Region, region)
    countries = list(db.scalars(select(Region.code).where(Region.continent == region).order_by(Region.code)))
    if area is None and not countries:
        raise HTTPException(404, "There is no continent with this name, nor a country or region with this code")
    try:
        if area is None:
            reports = usual.continent(db, region, countries)
        elif area.code == area.country_code:
            reports = usual.country(db, area.code)
        else:
            reports = usual.region(db, area.code, area.name)
    except SourceError as err:
        raise HTTPException(502, str(err)) from None
    listed = by_scientific_name(db, reports)
    rare = min(sum(reports.values()) * RARE_SHARE, RARE_REPORTS if area else RARE_REPORTS_CONTINENT)
    mine = taken_by_species(db, user, PhotoFilters(region=region))
    # Those photographed first, as rarities; a report of the species then says better
    found = {species_id: (taken.species, True) for species_id, taken in mine.items()}
    found |= {species.id: (species, reports[name] < rare) for name, species in listed.items()}
    rows = []
    for species, is_rare in found.values():
        taken = mine.get(species.id, NONE_TAKEN)
        row = ChecklistSpecies(species=species, rare=is_rare, photos=taken.photos, cover_photo_id=taken.cover_photo_id)
        rows.append(row)
    # In taxonomic order, those without a place in it last
    rows.sort(key=lambda row: (row.species.taxon_order is None, row.species.taxon_order, row.species.scientific_name))
    continent = area.country_continent if area else region
    return Checklist(continent=continent, region=area, species=rows, unlisted=len(reports) - len(listed))
