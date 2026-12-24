# Plan 0012: The Species tab and a page per species

Status: built, decisions to confirm in the pull request · Roadmap: [Phase 2](../../ROADMAP.md#phase-2-locations--species), "Species page" · Date: 2026-12-24

## 1. What it is

- **Species tab** (`/species`): the species you have photographed, each with its newest photo and how many there are.
  A search over the three names, and three orders: field guide (taxonomic), latest, most photos.
- **A species' page** (`/species/{id}`): its names in English, Portuguese and Latin, its family and order, a link to
  eBird, when you photographed it (first and last day), where (each region links to those photos in the Catalogue),
  and the photos themselves with the same tiles and details panel as the Catalogue.
- The species in a photo's details link to their page.

## 2. API

- `GET /photos/species`: the species of the matching photos, in taxonomic order, as `{species, photos,
  cover_photo_id, first_day, last_day}`. It takes the Catalogue's filters. A photo of two species counts for both, so
  `?species_id=4` also lists what was photographed together with species 4.
- `GET /photos/regions` now takes the filters too, for the places on a species' page.

No migration.

## 3. Frontend

The Catalogue's list, grid and details panel are now `usePhotoList`, `PhotoGrid` and `PhotoPanel`, shared with the
species page (and later with a stop's page). The Catalogue behaves as before; its tests only changed for the order of
the first requests.

A new page now starts at its top (`ScrollRestoration` in `Layout`, by path). Opening a photo or changing a filter
leaves the page where it is.

## 4. Decisions

| # | Decision | Alternative |
|---|---|---|
| D1 | The tab lists only species you have photographed | All 11,000, which is Phase 3's region checklist |
| D2 | The newest photo is the cover | A favourite you choose, later |
| D3 | No headings per family; the order is enough for now | Headings with family names, which need eBird's common family names in the import |
| D4 | Days come from the camera's clock, as in the date filter | |

This also gives Phase 3's life list most of what it needs: the tab without a region already is one.

## 5. Not here

- Deleting, renaming or merging a species from its page (merging stays in the photo's details).
- Notes on a species.
