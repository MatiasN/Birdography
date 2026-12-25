"""The Near me tab: the species reported around a position lately, and which of them the user has photographed."""

import math
from datetime import date

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import aliased

from app import ebird
from app.auth import CurrentUser
from app.db import DB, normalize
from app.models import Region, Species
from app.photos import PhotoFilters, RegionOut, list_photographed_species

router = APIRouter(prefix="/near", tags=["near me"])
EARTH_KM = 6371


class NearSpecies(BaseModel):
    """As on photos, but `id` is None for a species that isn't in the list, as before `import-species`."""

    id: int | None
    scientific_name: str
    name_en: str | None
    name_pt: str | None
    ebird_code: str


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
        503: {"description": "The server has no eBird key; `setup` is true"},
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
    try:
        sightings = ebird.recent(lat, lon, radius, days)
    except ebird.NoKey as err:
        return JSONResponse({"detail": str(err), "setup": True}, status_code=503)
    except ebird.EbirdError as err:
        raise HTTPException(502, str(err)) from None

    # A few species of the list have no eBird code: those are found by their scientific name.
    codes = {sighting.scientific_name: sighting.code for sighting in sightings}

    def code(row: Species) -> str | None:
        return row.ebird_code or codes.get(row.scientific_name)

    known = select(Species).where(
        or_(Species.ebird_code.in_(codes.values()), Species.scientific_name.in_(codes)), Species.deleted_at.is_(None)
    )
    species = {code(row): row for row in db.scalars(known)}
    mine = {code(row["species"]): row for row in list_photographed_species(db, user, PhotoFilters())}
    found = [
        SightingOut(
            species=NearSpecies(
                id=species[s.code].id,
                scientific_name=species[s.code].scientific_name,
                name_en=species[s.code].name_en,
                name_pt=species[s.code].name_pt,
                ebird_code=s.code,
            )
            if s.code in species
            else NearSpecies(
                id=None, scientific_name=s.scientific_name, name_en=s.name, name_pt=None, ebird_code=s.code
            ),
            photos=mine[s.code]["photos"] if s.code in mine else 0,
            cover_photo_id=mine[s.code]["cover_photo_id"] if s.code in mine else None,
            seen_on=s.seen_on,
            count=s.count,
            lat=s.lat,
            lon=s.lon,
            distance_km=round(distance_km(lat, lon, s.lat, s.lon), 1),
            hotspot=s.hotspot,
            hotspot_id=s.hotspot_id,
        )
        for s in sightings
    ]
    return sorted(found, key=lambda sighting: sighting.distance_km)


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
