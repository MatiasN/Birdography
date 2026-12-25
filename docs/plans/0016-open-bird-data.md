# Plan 0016: Open bird data, Likely near me and regional checklists

Status: proposed, nothing built · Roadmap: [Phase 3](../../ROADMAP.md#phase-3-gap-tracking) · Date: 2026-12-25

Birdography moves from the eBird API to data anyone may use for any purpose. *Near me* becomes **Likely near me**: the
species usually found around a place at this time of year, instead of the latest reports. The same data gives the regional
checklists.

## 1. Why

The eBird API may only be used non-commercially without eBird's written permission. That limits what anyone can do with an
MIT-licensed app that depends on it. It isn't only Near me: the species list (`import-taxonomy`) comes from the
same API. Open data also needs no key, so both features work on a fresh install.

## 2. Sources

| For | Source | Licence |
|---|---|---|
| Where and when species are seen | [eBird Observation Dataset](https://doi.org/10.15468/aomfnb), published by eBird on GBIF once a year, through the [GBIF API](https://techdocs.gbif.org/en/openapi/) | CC BY 4.0 |
| Species, order, English names | [AviList](https://www.avilist.org) or the [IOC World Bird List](https://www.worldbirdnames.org/new/ioc-lists/) | CC BY |
| Portuguese names | To find: the IOC list's multilingual edition, or Wikidata (CC0) | To check |

Every source is credited on the pages that use it and in the README.

Checked on 2026-12-25 with real requests, no key:

- 25 km around Lisbon, Decembers of 2016 to 2025: 138,733 records, with the number per species in one answer.
- Portugal, all years: 11.5 million records and several hundred species, the rarest with a single one. So rarities can be
  told from regular species, which the eBird API's region list could not do.
- The dataset ends on 2025-12-31. **It says what is usual, never what is there today.**

GBIF limits rapid or numerous searches (HTTP 429) without giving a number, so answers are kept (section 4).

## 3. Likely near me

- The place is chosen as now: your position, a search or the map; 10, 25 or 50 km.
- Species reported there in this calendar month over the last 10 years, the most reported first, each marked as
  photographed or not. *All · Missing · Photographed* stays. The days and *latest* controls go, as do the hotspots.
- A month can be picked, to plan a trip.
- Shown as *Very likely · Likely · Possible*, from how often a species is reported compared with the most reported one
  there. **Not a percentage:** that needs the number of checklists, which GBIF doesn't return directly. And common,
  easily seen birds are reported more, so the order is a guide and the page says so.
- *Feeling lucky?* becomes the first missing species of this list.
- The map keeps the search area and loses the markers of single sightings.

GBIF is told the position rounded to about 1 km, the radius and the month. Nothing about the user or their photos.

## 4. Storage and matching

- `species.gbif_key` is new: GBIF's number for the species, found by scientific name when the list is imported.
- `area_species` keeps each answer: the area (a rounded circle and month, or a region), the species, the number of records and
  when it was fetched. The data changes once a year, so an answer is good for 90 days, and an old one is used
  when GBIF can't be reached.
- Lists disagree on some species (splits, lumps, renames). Those that don't match are counted and shown as "not in your
  species list", never dropped silently.
- **Existing installs:** the import finds species by scientific name and keeps their ids, so photos keep their species.
  Any that don't match stay as they are and are listed, as `import-taxonomy` does today. eBird codes are removed in step 4.

## 5. Regional checklists

- `GET /checklists/{region}`: the region's species, with your photos taken there. A species you photographed there that isn't on
  the list is added.
- Species tab: a region picker. *Everywhere* is today's page and is the life list. A region shows
  "84 of 312 photographed" and *All · Photographed · Missing*.
- **Rarities** are listed apart and not counted as missing. To start with: under 1 in 10,000 of the region's records.
- Countries first. Regions (`PT-11`) need our codes matched to the areas GBIF uses (GADM), a table built by a script as in
  plan 0011. GBIF also has a continent filter, to be tried.

## 6. Steps

One pull request each.

| Step | What |
|---|---|
| 1 | Species list from an open source, with Portuguese names: compare the candidates, confirm their licences, import, match existing species |
| 2 | `app/gbif.py`, `gbif_key` and `area_species`: ask, keep, refresh; tests never call GBIF |
| 3 | Likely near me: API and page, replacing Near me |
| 4 | Remove the eBird API: `ebird.py`, `EBIRD_API_KEY`, the old import and eBird codes |
| 5 | `GET /checklists/{region}` for countries, then regions |
| 6 | Region picker in the Species tab, and *Feeling lucky?* |

Until step 4 is merged the app still contains eBird API data and its non-commercial terms still apply. An install
that already ran `import-taxonomy` must also run the new import.

## 7. Decisions

| # | Decision | Alternative |
|---|---|---|
| D1 | eBird's API is removed | Kept as an option with your own key: live sightings stay, with two sources to maintain and licences to keep apart |
| D2 | Asked through the API when needed | The whole dataset downloaded: over a billion records |
| D3 | Only eBird's dataset on GBIF | Every dataset there: more recent records, but mixed licences, some non-commercial |
| D4 | The last 10 years | All years: more records, and birds that are gone |

## 8. Questions for Matias

- **Q1.** Losing live sightings is the price: no "seen here yesterday". Fine to remove them entirely (D1)?
- **Q2.** Portuguese names: if no open list is complete, show the English name where one is missing (proposed), or keep a
  list in the repository that people can correct?
- **Q3.** The link to a species' page on eBird.org: keep it as an ordinary link (proposed; it needs a code, so it may become
  a search), or remove it?

## 9. Not here

- **Sightings shared by Birdography's own users**, to add recent ones over time. It needs its own plan: strictly opt in,
  a licence users agree to, rounded positions, and nests and sensitive species hidden.
- Importing your own eBird checklists from a CSV file (Phase 4): your data, not the API.
