# Plan 0015: Near me

Status: built, decisions to confirm in the pull request · Roadmap: [Phase 2](../../ROADMAP.md#phase-2-species-regions--places), "Near me tab", and Phase 3, "Missing filter in Near me" · Date: 2026-12-25

The species reported to eBird around a position lately, each marked as photographed or not yet.

Changed since by [plan 0016](0016-open-bird-data.md): this is now the *Seen lately* view, shown only with a key, and
species are matched by scientific name.

## 1. Where the sightings come from

eBird's [recent nearby observations](https://documenter.getpostman.com/view/664302/S1ENwy59):
`GET /v2/data/obs/geo/recent`, the latest report of each species within a radius (50 km at most) in the last days (30 at
most).

- It needs a key: free, one per installation, from https://ebird.org/api/keygen, in `.env` as `EBIRD_API_KEY`. Without one,
  the tab says how to get it and everything else works as before.
- **What eBird is told:** the position to two decimals (about a kilometre), the radius, the days and the key. Nothing
  about the user or their photos.
- Answers are kept in memory for 30 minutes (the last 200), so changing the filter, the order or going back asks nothing
  new. Failures aren't kept.
- eBird's terms: sightings are shown with a link to eBird.org, the key is never shown or logged, and commercial use needs
  their written permission. The last one matters to anyone who wants to charge for hosting Birdography.

A report at a private spot comes with a name that can be someone's address. The API leaves it out: only public hotspots
are named and linked.

## 2. Photographed or not

A sighting is matched to the species list by eBird code, and to the user's photos through it. Before `import-taxonomy`,
or for a species newer than the list, eBird's own names are shown, without a link, as not photographed.

`GET /near?lat=&lon=&radius=25&days=14` answers the nearest first. The rest happens in the browser.

## 3. The tab

- **Where:** *Use my position*, a search, a click on the map, or dragging the pin that marks the spot.
  The address keeps it (`/near-me?lat=37.02&lon=-7.93`), so a search can be bookmarked and the back button works.
- **What:** 10, 25 or 50 km; 7, 14 or 30 days; all, missing or photographed; nearest or latest first.
- Each species: your newest photo of it, its names, when, how far, how many, and the hotspot.
- The map shows the area and the spots: amber where a species is still to photograph, green otherwise.

Browsers only share the position with sites served over HTTPS, or on `localhost`. Opened as `http://192.168.1.10:3000`
the button says so, and the search and the map still work.

The search finds the user's own named places, and every country and region of the world from the app's own map
(`GET /near/regions?q=`). A region is looked at from a point inside it, so a large one is better refined on the map. Names are
the map's: "Spain", not "Espanha".

## 4. Decisions

| # | Decision | Alternative |
|---|---|---|
| D1 | No address search: own places, regions and the map | A geocoder such as Nominatim finds towns, but sends every search to a third party |
| D2 | Position sent to eBird to about a kilometre | Nothing finer is possible: it is eBird's own limit |
| D3 | Sightings not yet reviewed by eBird are left out (its default) | Include them, marked: rarities sooner, and more mistakes |
| D4 | Private spots are on the map but not named | Name them, as eBird does |
| D5 | Kept 30 minutes in memory | In the database: survives restarts, needs cleaning up |

## 5. Not here

- How likely a species is: "reported lately" isn't a probability. That is "Feeling lucky?" in Phase 3.
- Rare bird alerts, and the full list of sightings of one species.
