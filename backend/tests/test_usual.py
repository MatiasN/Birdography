"""Keeping what GBIF answers (plan 0016 step 2). GBIF itself is never called."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app import usual
from app.db import engine
from app.models import AreaSpecies
from app.sources import SourceError, gbif

LISBON = (38.7223, -9.1393, 25, 12)


@pytest.fixture
def source(monkeypatch):
    """GBIF's side: `source.reports` is its answer (None when it can't), `source.asked` what it was asked."""

    class Source:
        reports: dict | None = {"turdus merula": 9, "ardea cinerea": 5, "corvus corone": 7}

        def __init__(self):
            self.asked = []

        def around(self, *area):
            self.asked.append(area)
            if self.reports is None:
                raise SourceError("GBIF can't be reached")
            return self.reports

    source = Source()
    monkeypatch.setattr(gbif, "around", source.around)
    monkeypatch.setattr(gbif, "country", source.around)
    monkeypatch.setattr(gbif, "countries", source.around)
    monkeypatch.setattr(gbif, "region", source.around)
    return source


def around(*area) -> list[tuple[str, int]]:
    with Session(engine) as db:
        return list(usual.around(db, *area).items())


def age(days: int) -> None:
    with Session(engine) as db:
        db.execute(update(AreaSpecies).values(fetched_at=datetime.now(UTC) - timedelta(days=days)))
        db.commit()


def test_an_area_is_asked_once(source):
    source.reports = {"turdus merula": 9, "corvus corone": 7, "ardea cinerea": 5}
    first = around(*LISBON)
    assert first == [("turdus merula", 9), ("corvus corone", 7), ("ardea cinerea", 5)]
    assert around(*LISBON) == first  # in the same order
    assert around(38.7199, -9.1401, 25, 12) == first  # a few hundred metres away
    assert source.asked == [(38.72, -9.14, 25, 12)]


def test_each_radius_and_month_has_its_own_answer(source):
    for area in (LISBON, (*LISBON[:2], 50, 12), (*LISBON[:2], 25, 1), (38.80, *LISBON[1:])):
        around(*area)
    assert len(source.asked) == 4


def test_an_area_where_nothing_was_reported_is_kept_too(source):
    source.reports = {}
    assert around(*LISBON) == around(*LISBON) == []
    assert len(source.asked) == 1


def test_an_answer_is_good_for_90_days(source):
    around(*LISBON)
    source.reports = {"ciconia ciconia": 3}
    age(89)
    assert len(around(*LISBON)) == 3
    age(91)
    assert around(*LISBON) == around(*LISBON) == [("ciconia ciconia", 3)]
    assert len(source.asked) == 2
    with Session(engine) as db:
        (row,) = db.scalars(select(AreaSpecies)).all()
    assert row.fetched_at > datetime.now(UTC) - timedelta(minutes=5)


def test_an_old_answer_is_used_when_gbif_cannot_answer(source):
    around(*LISBON)
    age(200)
    source.reports = None
    assert around(*LISBON)[0] == ("turdus merula", 9)
    assert len(source.asked) == 2


def test_no_answer_at_all(source):
    source.reports = None
    with pytest.raises(SourceError):
        around(*LISBON)


def test_a_country_is_kept_as_well(source):
    for _ in range(2):
        with Session(engine) as db:
            assert usual.country(db, "PT") == source.reports
    assert source.asked == [("PT",)]


def test_a_continent_is_kept_under_its_name(source):
    with Session(engine) as db:
        for _ in range(2):
            assert usual.continent(db, "Europe", ["ES", "PT"]) == source.reports
        assert db.scalars(select(AreaSpecies.area)).all() == ["Europe"]
    assert source.asked == [(["ES", "PT"],)]


def test_a_region_is_kept_apart_from_its_country(source):
    with Session(engine) as db:
        usual.country(db, "PT")
        for _ in range(2):
            assert usual.region(db, "PT-11", "Lisboa") == source.reports
    assert source.asked == [("PT",), ("PT-11", "Lisboa")]
