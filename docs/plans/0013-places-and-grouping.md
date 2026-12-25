# Plan 0013: Places, and grouping the Catalogue

Status: built, decisions to confirm in the pull request · Roadmap: [Phase 2](../../ROADMAP.md#phase-2-locations--species), "Group photos into location stops", "Catalogue grouping", "Stop detail", "Location search" · Date: 2026-12-24

The roadmap's *stops* are called **places** in the app: "Salreu" with every photo taken there, whichever the day.

## 1. How photos are grouped

`app/places.py`, called wherever a photo's position is written (upload, a spot chosen on the map, `reread-metadata`):

1. The photo joins your nearest place within **1 km**.
2. If there is none, it starts a new place at its own position, without a name.

- **A place never moves.** It stays where its first photo put it, so photos added later don't regroup the others or
  break a link. The alternative, clustering everything again after each upload, would.
- **By hand wins.** A photo put in a place through the API or by a merge (`photos.location_manual`) stays there
  whatever its position.
- **Leftovers go.** A place nobody named is deleted when its last photo leaves or is purged. A named one stays.
- **Two uploads at once** from a new spot start one place, not two: a PostgreSQL advisory lock per user, held only for
  the last step of the upload.

Photos already in the catalogue get their places with `python -m app.cli group-photos`.

## 2. Storage

Migration 0003, on the `locations` table that was there since Phase 1: `name` can be empty, `region_code` is new.
`photos.location_manual` is new.

## 3. API

| | |
|---|---|
| `GET /photos/locations` | the places of the matching photos, latest visited first: photos, species, newest photo, first and last day |
| `GET /photos?location_id=` | the photos of a place (also for the points, the summary, the species and the regions) |
| `PATCH /locations/{id}` | name a place |
| `POST /locations/{id}/merge-into/{target}` | two places that are one; the first is deleted |

Photos carry `location: {id, name}` next to `location_id`.

## 4. UI

- **Catalogue:** *Photos · Places · Species* under the filters, kept in the URL (`?view=places`). The filters apply to
  all three. Places are listed by country and region, with a search over the names of places, regions and countries.
- **A place's page** (`/catalogue/places/{id}`): name and *Rename*, region, first and last visit, a map, every species
  photographed there, the photos, and *Merge* (the 8 nearest places, with their distance, and a second click to
  confirm).
- A photo's details link to its place.

## 5. Decisions

| # | Decision | Alternative |
|---|---|---|
| D1 | 1 km around a place's first photo | 500 m splits a walk around a marsh; 2 km joins neighbouring reserves. `places.RADIUS_M` |
| D2 | A place is a spot, not a visit | A stop per day and spot, which would list Salreu forty times |
| D3 | New places have no name until you give one | Names of nearby towns (GeoNames, CC BY) or eBird hotspots, once there is an eBird key: a hotspot's name is what a birder would call it |
| D4 | Cards per place and per species, leading to a page | Photos under headings in one long page, which is slow to scroll with many places |
| D5 | A merge can't be undone | Keeping the source in the trash |

## 6. Not here

- Moving a single photo to another place from the UI (the API has it).
- Splitting a place, and moving its position.
- Places on the Map tab.
