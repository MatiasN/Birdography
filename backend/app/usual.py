"""The species usually found in an area, asked from GBIF once and then kept (plan 0016 §4)."""

from datetime import UTC, datetime, timedelta

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import AreaSpecies
from app.sources import SourceError, gbif

KEEP = timedelta(days=90)  # the dataset changes once a year


def around(db: Session, lat: float, lon: float, radius_km: int, month: int) -> dict[str, int]:
    """`gbif.around`, from the database when it was asked in the last 90 days. An older answer is asked again, and still
    used when GBIF can't answer. Raises `SourceError` when there is none at all."""
    lat, lon = round(lat, 2), round(lon, 2)  # as GBIF gets them, so that people near each other share an answer
    area = f"{lat:.2f},{lon:.2f},{radius_km}km,{month}"
    known = db.get(AreaSpecies, area)
    if known is None or known.fetched_at < datetime.now(UTC) - KEEP:
        try:
            reports = gbif.around(lat, lon, radius_km, month)
        except SourceError:
            if known is None:
                raise
        else:
            _keep(db, area, reports)
            return reports
    # The database doesn't keep the order
    return dict(sorted(known.reports.items(), key=lambda item: -item[1]))


def _keep(db: Session, area: str, reports: dict[str, int]) -> None:
    values = {"reports": reports, "fetched_at": datetime.now(UTC)}
    # Someone else may have asked for the same area meanwhile
    db.execute(
        insert(AreaSpecies).values(area=area, **values).on_conflict_do_update(index_elements=["area"], set_=values)
    )
    db.commit()
