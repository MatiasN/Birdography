"""The species of a country or a region of one, from ten years of reports, and which of them the user photographed
there (plan 0016 §6)."""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app import usual
from app.auth import CurrentUser
from app.db import DB
from app.models import Region
from app.photos import PhotoFilters, RegionOut, SpeciesBrief, list_photographed_species
from app.sources import SourceError
from app.species import by_scientific_name

router = APIRouter(prefix="/checklists", tags=["checklists"])
# A rarity is reported less than both. The share alone would make rarities of half of Brazil's species, where the
# records are many; the number alone, of most species of a country few people report from.
RARE_SHARE = 1 / 10_000
RARE_REPORTS = 500  # in ten years


class ChecklistSpecies(BaseModel):
    species: SpeciesBrief
    rare: bool  # hardly ever reported there, so not one to count as missing
    photos: int  # how many the user took of it there; 0 is a species still to photograph
    cover_photo_id: int | None  # the newest one


class Checklist(BaseModel):
    region: RegionOut
    species: list[ChecklistSpecies]  # in taxonomic order
    unlisted: int  # species reported there that the species list doesn't have


@router.get(
    "/{region}",
    response_model=Checklist,
    responses={502: {"description": "GBIF can't answer; `detail` says why"}},
)
def checklist(region: str, db: DB, user: CurrentUser):
    """The species of a country ("PT") or of a region of one ("PT-11"), with the user's photos taken there. A species
    photographed there that was never reported is in it too, as a rarity. GBIF gets the country and the region, and
    nothing about the user."""
    area = db.get(Region, region)
    if area is None:
        raise HTTPException(404, "There is no country or region with this code")
    try:
        if area.code == area.country_code:
            reports = usual.country(db, area.code)
        else:
            reports = usual.region(db, area.code, area.name)
    except SourceError as err:
        raise HTTPException(502, str(err)) from None
    listed = by_scientific_name(db, reports)
    rare = min(sum(reports.values()) * RARE_SHARE, RARE_REPORTS)
    mine = {row["species"].id: row for row in list_photographed_species(db, user, PhotoFilters(region=area.code))}
    # Those photographed first, as rarities; a report of the species then says better
    found = {row["species"].id: (row["species"], True) for row in mine.values()}
    found |= {species.id: (species, reports[name] < rare) for name, species in listed.items()}
    rows = [
        ChecklistSpecies(
            species=species,
            rare=is_rare,
            photos=mine[species.id]["photos"] if species.id in mine else 0,
            cover_photo_id=mine[species.id]["cover_photo_id"] if species.id in mine else None,
        )
        for species, is_rare in found.values()
    ]
    # In taxonomic order, those without a place in it last
    rows.sort(key=lambda row: (row.species.taxon_order is None, row.species.taxon_order, row.species.scientific_name))
    return Checklist(region=area, species=rows, unlisted=len(reports) - len(listed))
