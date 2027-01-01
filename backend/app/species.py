from collections.abc import Iterable
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import ARRAY, String, cast, delete, exists, func, or_, select, union, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import keywords
from app.auth import CurrentUser
from app.db import DB, contains, normalize, starts_with, visible, visible_or_404
from app.models import Photo, PhotoSpecies, Species, SpeciesFavourite, User

router = APIRouter(prefix="/species", tags=["species"])
NOT_FOUND = "Species not found"
# What keywords and the search are compared with
NAMES = (Species.scientific_name, Species.name_en, Species.name_en_us, Species.name_pt)


class SpeciesFields(BaseModel):
    # The limits are the columns'
    scientific_name: str = Field(max_length=200)
    name_en: str | None = Field(None, max_length=200)
    name_pt: str | None = Field(None, max_length=200)
    family: str | None = Field(None, max_length=200)
    order_name: str | None = Field(None, max_length=100)
    ebird_code: str | None = Field(None, max_length=16)
    taxon_order: float | None = Field(None, ge=0, lt=100_000_000)


class SpeciesIn(SpeciesFields):
    """A new species: the scientific name, and a common name in English, Portuguese or both. Surrounding spaces
    are dropped and blank names count as missing."""

    @field_validator("scientific_name")
    @classmethod
    def _scientific(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("The scientific name is required")
        return value.strip()

    @field_validator("name_en", "name_pt", "family", "order_name", "ebird_code", mode="before")
    @classmethod
    def _strip(cls, value):
        return (value.strip() or None) if isinstance(value, str) else value

    @model_validator(mode="after")
    def _named(self):
        if not (self.name_en or self.name_pt):
            raise ValueError("Give the English name, the Portuguese name or both")
        return self


class SpeciesOut(SpeciesFields):
    model_config = ConfigDict(from_attributes=True)

    id: int


def by_scientific_name(db: Session, names: Iterable[str]) -> dict[str, Species]:
    """The species with these scientific names, given in lower case, by that name."""
    name = func.lower(Species.scientific_name)
    known = select(name, Species).where(name.in_(names), Species.deleted_at.is_(None))
    return {row[0]: row.Species for row in db.execute(known)}


def from_keywords(db: Session, words: list[str]) -> list[PhotoSpecies]:
    """Links to the species that keywords name in English (British or American), Portuguese or by scientific name
    (ignoring case, accents and hyphens), in the order of the words. A word that is the name of several species
    says nothing."""
    if not words:
        return []
    word = func.unnest(cast(words, ARRAY(String))).table_valued("value", with_ordinality="place").render_derived()
    # One join per name, not one with OR: an equality can be hashed, so each name is normalized once, not per word.
    per_name = (
        select(word.c.place, Species.id)
        .join_from(word, Species, normalize(name) == normalize(word.c.value))
        .where(Species.deleted_at.is_(None))
        for name in NAMES
    )
    found = union(*per_name).subquery()
    matches: dict[int, list[int]] = {}
    for place, species_id in db.execute(select(found).order_by(found.c.place)):
        matches.setdefault(place, []).append(species_id)
    ids = dict.fromkeys(candidates[0] for candidates in matches.values() if len(candidates) == 1)
    return [PhotoSpecies(species_id=species_id, position=i) for i, species_id in enumerate(ids)]


def tag_from_keywords(db: Session) -> int:
    """Give photos without a species those their keywords name: after `import-species`, or for photos uploaded
    before keywords were read. Returns how many got one."""
    tagged = 0
    for photo in db.scalars(select(Photo).where(~Photo.species_links.any(), Photo.exif.is_not(None))):
        if links := from_keywords(db, keywords.read(photo.exif)):
            photo.species_links = links
            tagged += 1
    db.commit()
    return tagged


def _of_the_list(species: Species) -> bool:
    """Whether it comes from the species list, and wasn't added by hand."""
    return bool(species.ebird_code) or species.taxon_order is not None


def _photographed_by(user: User):
    """Whether the user has a photo (not in the trash) showing the species."""
    return exists().where(
        PhotoSpecies.species_id == Species.id,
        PhotoSpecies.photo_id == Photo.id,
        Photo.owner_id == user.id,
        Photo.deleted_at.is_(None),
    )


@router.get("", response_model=list[SpeciesOut])
def list_species(
    db: DB,
    user: CurrentUser,
    q: str | None = None,
    photographed: bool = False,
    limit: int = Query(50, ge=0, le=200),
    offset: int = Query(0, ge=0),
):
    """Species in taxonomic order. With `q`, those with a name containing it (English, American, Portuguese
    or scientific, ignoring case, accents and hyphens), ranked: species you have photographed first, then names
    starting with it (or with a word starting with it), then taxonomic order. `photographed` keeps only species
    you have photographed."""
    mine = _photographed_by(user)
    query = select(Species).where(Species.deleted_at.is_(None))
    if photographed:
        query = query.where(mine)
    order = [Species.taxon_order.asc().nulls_last(), Species.scientific_name]
    if q and q.strip():
        text = q.strip()
        query = query.where(or_(*(contains(name, text) for name in NAMES)))
        starts = or_(*(starts_with(name, text) for name in NAMES), *(contains(name, f" {text}") for name in NAMES))
        # NULL when a name is missing and none starts with it: it would sort before true
        order = [mine.desc(), func.coalesce(starts, False).desc(), *order]
    return db.scalars(query.order_by(*order).limit(limit).offset(offset)).all()


@router.get("/{species_id}", response_model=SpeciesOut)
def get_species(species_id: int, db: DB):
    return visible_or_404(db, Species, species_id, NOT_FOUND)


EXISTS = "Species with this scientific name or eBird code already exists"


@router.post(
    "",
    response_model=SpeciesOut,
    status_code=201,
    responses={409: {"description": "Exists already; `species_id` is it, unless it is in the trash"}},
)
def create_species(data: SpeciesIn, db: DB):
    """Add a species. The scientific name is unique regardless of case, so "ardea cinerea" finds Ardea cinerea."""
    clash = func.lower(Species.scientific_name) == data.scientific_name.lower()
    if data.ebird_code:
        clash = or_(clash, Species.ebird_code == data.ebird_code)
    existing = db.scalar(select(Species).where(clash))
    if existing is None:
        species = Species(**data.model_dump(), names_manual=True)
        db.add(species)
        try:
            db.commit()
        except IntegrityError:  # created by someone else in the meantime
            db.rollback()
            existing = db.scalar(select(Species).where(clash))
        else:
            db.refresh(species)
            return species
    if existing is None or existing.deleted_at is not None:
        raise HTTPException(409, EXISTS)
    return JSONResponse({"detail": EXISTS, "species_id": existing.id}, status_code=409)


@router.post("/{species_id}/merge-into/{target_id}", response_model=SpeciesOut)
def merge_species(species_id: int, target_id: int, db: DB):
    """You found out which species a hand-added one is: its photos move to `target` and it goes to the trash."""
    try:
        return merge(db, species_id, target_id)[0]
    except LookupError as err:
        raise HTTPException(404, str(err)) from None
    except ValueError as err:
        raise HTTPException(400, str(err)) from None


def merge(db: Session, source_id: int, target_id: int) -> tuple[Species, Species, int]:
    """Move every photo of the hand-added species `source_id` to `target_id` (keeping its place among the photo's
    species; a photo that has both keeps the target once), then trash the source. An account's favourite photo of the
    source becomes its favourite of the target, unless it has one already. Returns the target, the source and how
    many photos moved. Affects every account's photos, since species are shared. Raises `LookupError` when either
    species is missing or in the trash, `ValueError` when the source can't be merged into the target."""
    source, target = visible(db, Species, source_id), visible(db, Species, target_id)
    if source is None or target is None:
        raise LookupError(NOT_FOUND)
    if source.id == target.id:
        raise ValueError("A species cannot be merged into itself")
    if _of_the_list(source):
        raise ValueError("Only a species added by hand can be merged into another, not one of the species list")
    has_favourite = select(SpeciesFavourite.user_id).where(SpeciesFavourite.species_id == target.id)
    db.execute(
        update(SpeciesFavourite)
        .where(SpeciesFavourite.species_id == source.id, SpeciesFavourite.user_id.not_in(has_favourite))
        .values(species_id=target.id)
    )
    db.execute(delete(SpeciesFavourite).where(SpeciesFavourite.species_id == source.id))
    has_target = select(PhotoSpecies.photo_id).where(PhotoSpecies.species_id == target.id)
    moved = db.execute(
        update(PhotoSpecies)
        .where(PhotoSpecies.species_id == source.id, PhotoSpecies.photo_id.not_in(has_target))
        .values(species_id=target.id)
    ).rowcount
    db.execute(delete(PhotoSpecies).where(PhotoSpecies.species_id == source.id))
    source.deleted_at = datetime.now(UTC)
    db.commit()
    db.expire_all()
    return target, source, moved


@router.delete("/{species_id}", status_code=204)
def delete_species(species_id: int, db: DB, user: CurrentUser):
    """Move a species added by hand to the trash, unless another account's photos show it: species are shared. Photos
    keep their link and show it again if the species is restored."""
    species = visible_or_404(db, Species, species_id, NOT_FOUND)
    if _of_the_list(species):
        raise HTTPException(400, "Only a species added by hand can be deleted, not one of the species list")
    others = select(PhotoSpecies.photo_id).join(Photo, Photo.id == PhotoSpecies.photo_id)
    others = others.where(PhotoSpecies.species_id == species.id, Photo.owner_id != user.id, Photo.deleted_at.is_(None))
    if db.scalar(select(others.exists())):
        raise HTTPException(409, "Another account has photos of this species")
    species.deleted_at = datetime.now(UTC)
    db.commit()
