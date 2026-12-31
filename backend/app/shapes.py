"""What several parts of the API answer with: a species, a region and a place, as photos and checklists show them."""

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

PlaceName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class SpeciesBrief(BaseModel):
    """A species as a photo shows it; the full record is at /species/{id}."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    scientific_name: str
    name_en: str | None
    name_en_us: str | None  # to search by, where it isn't `name_en`
    name_pt: str | None
    ebird_code: str | None  # None for a species added by hand, and for a few of the list
    taxon_order: float | None  # None for a species added by hand


class RegionOut(BaseModel):
    """Where a photo was taken: a region of a country, or the country itself where it has none."""

    model_config = ConfigDict(from_attributes=True)

    code: str  # eBird's: "PT-11", or "PT" for a country
    name: str
    country_code: str
    country: str = Field(validation_alias="country_name")
    continent: str = Field(validation_alias="country_continent")


class PlaceBrief(BaseModel):
    """The place a photo belongs to; its page has the rest."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str | None  # None until the user names it


class PlaceOut(PlaceBrief):
    lat: float
    lon: float
    region: RegionOut | None
