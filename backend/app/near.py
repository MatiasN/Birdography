"""The species around a position, those usually found there and those reported lately, and which of them the user has
photographed."""

import math
from collections.abc import Iterable
from datetime import date
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, or_, select
from sqlalchemy.orm import aliased

from app import usual
from app.auth import CurrentUser
from app.config import settings
from app.db import DB, normalize
from app.models import Region, Species
from app.photos import PhotoFilters, RegionOut, SpeciesBrief, list_photographed_species
from app.sources import SourceError, ebird

router = APIRouter(prefix="/near", tags=["near me"])
EARTH_KM = 6371
# How a species' reports compare with those of the most reported one there. Not a chance of seeing it: that needs the
# number of outings, which GBIF doesn't give.
LEVELS = (("very_likely", 1 / 4), ("likely", 1 / 20), ("possible", 1 / 100), ("rare", 0))


def live_source():
    """Where sightings of the last days come from; None unless whoever runs the server set one up."""
    return ebird if settings.ebird_api_key else None


class Sources(BaseModel):
    live: bool  # whether `GET /near` can tell what was seen lately


@router.get("/sources", response_model=Sources)
def sources():
    """What this server can tell about the birds around a position, besides those usually found there."""
    return Sources(live=live_source() is not None)


class NearSpecies(BaseModel):
    """As on photos, but `id` is None for a species that isn't in the list, as before `import-species`."""

    model_config = ConfigDict(from_attributes=True)

    id: int | None
    scientific_name: str
    name_en: str | None
    name_pt: str | None


class SightingOut(BaseModel):
    species: NearSpecies
    photos: int  # how many the user has of it; 0 is a species still to photograph
    cover_photo_id: int | None  # the newest one
    seen_on: date  # the day of the latest report
    count: int | None  # how many birds, when the observer counted
    lat: float
    lon: float
    distance_km: float
    hotspot: str | None  # None at a spot that isn't a public hotspot
    hotspot_id: str | None


@router.get(
    "",
    response_model=list[SightingOut],
    responses={
        502: {"description": "eBird can't answer; `detail` says why"},
        503: {"description": "The server has no source of live sightings"},
    },
)
def near(
    db: DB,
    user: CurrentUser,
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    radius: int = Query(25, ge=1, le=ebird.MAX_RADIUS_KM, description="kilometres"),
    days: int = Query(14, ge=1, le=ebird.MAX_DAYS),
):
    """The species reported to eBird around a position, each with its latest sighting, the nearest first. eBird gets
    the position to two decimals (about a kilometre) and nothing about the user."""
    if (source := live_source()) is None:
        raise HTTPException(503, "This server has no source of live sightings")
    try:
        sightings = source.recent(lat, lon, radius, days)
    except SourceError as err:
        raise HTTPException(502, str(err)) from None
    species = _by_name(db, [sighting.listed_name for sighting in sightings])
    mine = {row["species"].id: row for row in list_photographed_species(db, user, PhotoFilters())}
    found = []
    for s in sightings:
        listed = species.get(s.listed_name)
        photographed = mine.get(listed.id) if listed else None
        found.append(
            SightingOut(
                species=NearSpecies.model_validate(listed)
                if listed
                else NearSpecies(id=None, scientific_name=s.scientific_name, name_en=s.name, name_pt=None),
                photos=photographed["photos"] if photographed else 0,
                cover_photo_id=photographed["cover_photo_id"] if photographed else None,
                seen_on=s.seen_on,
                count=s.count,
                lat=s.lat,
                lon=s.lon,
                distance_km=round(distance_km(lat, lon, s.lat, s.lon), 1),
                hotspot=s.hotspot,
                hotspot_id=s.hotspot_id,
            )
        )
    return sorted(found, key=lambda sighting: sighting.distance_km)


def _by_name(db: DB, names: Iterable[str]) -> dict[str, Species]:
    """The species of the list with these scientific names, in lower case, by that name."""
    name = func.lower(Species.scientific_name)
    known = select(name, Species).where(name.in_(names), Species.deleted_at.is_(None))
    return {row[0]: row.Species for row in db.execute(known)}


class LikelySpecies(BaseModel):
    species: SpeciesBrief
    likely: Literal["very_likely", "likely", "possible", "rare"]
    photos: int  # how many the user has of it; 0 is a species still to photograph
    cover_photo_id: int | None  # the newest one


class Likely(BaseModel):
    species: list[LikelySpecies]  # the most reported first
    unlisted: int  # species reported there that the species list doesn't have


@router.get("/likely", response_model=Likely, responses={502: {"description": "GBIF can't answer; `detail` says why"}})
def likely(
    db: DB,
    user: CurrentUser,
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    radius: int = Query(25, ge=1, le=50, description="kilometres"),
    month: int = Query(ge=1, le=12),
):
    """The species usually found around a position in a month, from ten years of reports: what is usual, not what is
    there today. GBIF gets the position to two decimals (about a kilometre) and nothing about the user."""
    try:
        reports = usual.around(db, lat, lon, radius, month)
    except SourceError as err:
        raise HTTPException(502, str(err)) from None
    species = _by_name(db, reports)
    mine = {row["species"].id: row for row in list_photographed_species(db, user, PhotoFilters())}
    top = max(reports.values(), default=0)
    found = [
        LikelySpecies(
            species=species[name],
            likely=next(level for level, least in LEVELS if count >= top * least),
            photos=mine[species[name].id]["photos"] if species[name].id in mine else 0,
            cover_photo_id=mine[species[name].id]["cover_photo_id"] if species[name].id in mine else None,
        )
        for name, count in reports.items()
        if name in species
    ]
    return Likely(species=found, unlisted=len(reports) - len(found))


def distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Along the surface (haversine)."""
    lat1, lon1, lat2, lon2 = map(math.radians, (lat1, lon1, lat2, lon2))
    a = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * EARTH_KM * math.asin(math.sqrt(a))


class RegionPosition(BaseModel):
    region: RegionOut
    lat: float
    lon: float


@router.get("/regions", response_model=list[RegionPosition])
def find_regions(db: DB, user: CurrentUser, q: str = Query(min_length=2, max_length=100)):
    """Regions of the world by their name or their country's, each with a position inside it to look around from:
    those whose name starts with `q` first, then by name. From the app's own map, so nothing is sent anywhere."""
    text = q.strip().replace("\\", r"\\").replace("%", r"\%").replace("_", r"\_")
    country = aliased(Region)
    name, country_name = normalize(Region.name), normalize(country.name)
    inside = func.ST_PointOnSurface(Region.shape)
    query = (
        select(Region, func.ST_Y(inside).label("lat"), func.ST_X(inside).label("lon"))
        .join(country, country.code == Region.country_code)
        .where(Region.shape.is_not(None))
        .where(or_(name.like(normalize(f"%{text}%")), country_name.like(normalize(f"%{text}%"))))
        .order_by(name.like(normalize(f"{text}%")).desc(), name.like(normalize(f"%{text}%")).desc())
        .order_by(name, country_name)
        .limit(20)
    )
    return [{"region": row.Region, "lat": round(row.lat, 2), "lon": round(row.lon, 2)} for row in db.execute(query)]
