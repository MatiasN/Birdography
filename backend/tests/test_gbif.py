"""The usual species of an area, from GBIF (plan 0016 step 2). GBIF itself is never called."""

import csv
import http.client
import io
import json
import urllib.error
from datetime import date
from urllib.parse import parse_qs, urlsplit

import pytest

from app import regions, sources, species_list
from app.sources import SourceError, gbif

LISBON = {"lat": 38.7223, "lon": -9.1393, "radius_km": 25, "month": 12}


@pytest.fixture
def api(monkeypatch):
    """GBIF, answering with the names and counts of `api.species` or raising `api.error`; the queries it got are in
    `api.queries`."""

    class Api:
        species = [("turdus merula", 5641), ("passer domesticus", 5370), ("turdus torquatus", 1)]
        answer = None
        error = None

        def __init__(self):
            self.queries = []

        def open(self, request, timeout):
            query = {key: values[0] for key, values in parse_qs(urlsplit(request.full_url).query).items()}
            self.queries.append(query)
            self.region_names = parse_qs(urlsplit(request.full_url).query).get("stateProvince")
            self.countries = parse_qs(urlsplit(request.full_url).query).get("country")
            if self.error:
                raise self.error
            start = int(query.get("facetOffset", 0))
            page = self.species[start : start + int(query["facetLimit"])]
            facet = {"field": "VERBATIM_SCIENTIFIC_NAME", "counts": [{"name": n, "count": c} for n, c in page]}
            return io.BytesIO(json.dumps(self.answer or {"count": 1, "facets": [facet]}).encode())

    api = Api()
    monkeypatch.setattr("urllib.request.urlopen", api.open)
    return api


def test_the_species_around_a_place_with_how_often_they_were_reported(api):
    assert gbif.around(**LISBON) == {"turdus merula": 5641, "passer domesticus": 5370, "turdus torquatus": 1}
    (query,) = api.queries
    assert query["datasetKey"] == gbif.DATASET
    assert query["geoDistance"] == "38.72,-9.14,25km"  # no closer than about a kilometre
    assert query["month"] == "12"
    assert query["year"] == f"{date.today().year - 10},{date.today().year}"


def test_the_species_of_a_country(api):
    assert gbif.country("PT") == dict(api.species)
    (query,) = api.queries
    assert query["country"] == "PT" and query["year"] == f"{date.today().year - 10},{date.today().year}"
    assert "month" not in query and "geoDistance" not in query


def test_the_species_of_several_countries_together(api):
    assert gbif.countries(["CA", "CP", "US"]) == dict(api.species)
    assert len(api.queries) == 1
    assert api.countries == ["CA", "US"]  # GBIF refuses the whole question when Clipperton is in it


def test_a_country_gbif_does_not_know_has_no_reports(api):
    assert gbif.country("CP") == {}
    assert api.queries == []


@pytest.mark.parametrize(
    ("code", "name", "ebird_names"),
    [
        ("PT-11", "Lisboa", ["Lisboa"]),
        ("PT-30", "Madeira", ["Região Autónoma da Madeira"]),
        ("DK-84", "Hovedstaden", ["Bornholm", "København", "Nordsjælland"]),  # eBird has three regions there
    ],
)
def test_the_species_of_a_region_by_the_names_ebird_has_for_it(api, code, name, ebird_names):
    assert gbif.region(code, name) == dict(api.species)
    (query,) = api.queries
    assert query["country"] == code[:2] and api.region_names == ebird_names
    assert "month" not in query and "geoDistance" not in query


def test_the_table_of_region_names_fits_the_regions():
    known = {row["code"]: row["name"] for row in regions.read()}
    with gbif.REGION_NAMES.open(encoding="utf-8", newline="") as file:
        rows = [(row["code"], row["ebird_name"]) for row in csv.DictReader(file)]
    assert {code for code, _ in rows} <= {code for code in known if "-" in code}
    names = [(code[:2], name) for code, name in rows]
    assert len(set(names)) == len(names)  # the reports of a name are counted in one region
    # Nor does a name in the table belong to a region that goes without a row
    without_row = {(code[:2], name) for code, name in known.items() if code not in dict(rows)}
    assert not without_row & set(names)


def test_nothing_reported_there(api):
    api.species = []
    assert gbif.around(**LISBON) == {}


def test_more_species_than_fit_in_one_answer(api):
    api.species = [(f"species {n}", 5000 - n) for n in range(2000)]
    assert gbif.around(**LISBON) == dict(api.species)
    assert [query.get("facetOffset") for query in api.queries] == [None, "1000", "2000"]


def test_species_get_the_name_the_list_gives_them(api):
    # A wren in another genus, and two crows that are one species in the list, which so becomes the most reported
    api.species = [("troglodytes troglodytes", 9), ("corvus corone", 8), ("corvus cornix", 4)]
    assert list(gbif.around(**LISBON).items()) == [("corvus corone", 12), ("nannus troglodytes", 9)]


def test_the_table_of_names_fits_the_species_list():
    listed = {entry["scientific_name"] for entry in species_list.read()}
    with sources.NAMES.open(encoding="utf-8", newline="") as file:
        rows = list(csv.DictReader(file))
    assert len({row["ebird_name"] for row in rows}) == len(rows) == 77
    assert not listed & {row["ebird_name"] for row in rows}
    assert {row["scientific_name"] for row in rows} <= listed


@pytest.mark.parametrize(
    ("error", "message"),
    [
        (urllib.error.HTTPError("https://api.gbif.org", 429, "Too Many Requests", {}, None), "too many requests"),
        (urllib.error.HTTPError("https://api.gbif.org", 503, "Unavailable", {}, None), r"an error \(503\)"),
        (urllib.error.URLError("no route"), "can't be reached"),
        (TimeoutError(), "can't be reached"),
        (ConnectionResetError(), "can't be reached"),
        (http.client.RemoteDisconnected(), "can't be reached"),
        (http.client.IncompleteRead(b"{"), "can't be reached"),
    ],
)
def test_gbif_cannot_answer(api, error, message):
    api.error = error
    with pytest.raises(SourceError, match=message):
        gbif.around(**LISBON)


@pytest.mark.parametrize("answer", [{"error": "?"}, {"facets": []}, {"facets": [{"counts": [{"name": "x"}]}]}, [1]])
def test_an_answer_that_makes_no_sense(api, answer):
    api.answer = answer
    with pytest.raises(SourceError, match="doesn't understand"):
        gbif.around(**LISBON)
