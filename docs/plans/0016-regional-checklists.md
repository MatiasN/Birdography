# Plan 0016: Regional checklists

Status: proposed, nothing built · Roadmap: [Phase 3](../../ROADMAP.md#phase-3-gap-tracking), "Regional checklists", "Species tab: pick a region" and "Life list in the Species tab" · Date: 2026-12-25

Pick Portugal, or Lisboa, in the Species tab and see which of its species you have photographed there and which are
still missing. The three roadmap items share one list and one page, so they are planned together.

## 1. Where the lists come from

eBird's `GET /v2/product/spplist/{region}`: the codes of every species ever reported in a region, in taxonomic order.
It takes the codes `regions` already has (`PT`, `PT-11`) and needs the key Near me uses (`EBIRD_API_KEY`).

- **It says "ever", not "expected".** A vagrant seen once in 1990 is on it like the House Sparrow, and the answer is only
  codes, with nothing to tell them apart. "Missing" will therefore never reach zero (question Q1).
- **eBird is told** the region and the key. Nothing about the user or their photos.
- **Terms:** eBird named as the source with a link, as in Near me. The
  [API terms](https://www.birds.cornell.edu/home/ebird-api-terms-of-use/) allow personal, non-commercial use. The
  [data access terms](https://www.birds.cornell.edu/home/ebird-data-access-terms-of-use) forbid passing original datasets
  on, so each installation fetches its own lists with its own key and none are shipped with Birdography. Neither
  mentions keeping answers in a database, and the second limits data to "applied and basic research and education" (question Q4).

To check with a real key in step 1, since the development environment has none: the size of an answer, that a
country and a region both work, and what comes back for a region eBird doesn't know.

## 2. Storage

Migration 0004, two tables shared by every account:

| Table | Columns |
|---|---|
| `checklists` | `region_code` (key, to `regions`), `fetched_at` |
| `checklist_species` | `region_code` (to `checklists`, cascade), `ebird_code`; both are the key |

- A list is fetched the first time someone opens its region, and again when it is over 30 days old. If eBird can't
  answer then, the old list is used, with its date.
- `ebird_code` is text, not a link to `species`: a list can be fetched before `import-taxonomy`, or name a species newer
  than the installed list. Those are counted and left out of the page, with a hint to run the import.
- A species' code can change in the yearly taxonomy. The next fetch corrects the list.

## 3. API

`GET /checklists/{region}` answers

```json
{"region": {}, "fetched_at": "…", "unknown": 0, "species": [{"species": {}, "photos": 3, "cover_photo_id": 12, "first_day": "…", "last_day": "…"}]}
```

- The list in taxonomic order. Each entry is what `GET /photos/species?region=` gives, with 0 photos and no cover
  for a missing species.
- **Photographed there** means a photo taken in that region, as the roadmap words it. A species photographed only elsewhere
  is missing here (question Q2).
- A species you photographed there that isn't on eBird's list is added, so the page never hides one of yours.
- Errors as in `GET /near`: 503 with `"setup": true` without a key, 502 with the reason, 404 for an unknown region.

## 4. The Species tab

- A region picker above the search: *Everywhere*, the regions you have photos in, then any other by name (the search of
  Near me, `GET /near/regions`). Kept in the address (`/species?region=PT-11`).
- **Everywhere** is today's page: every species you have photographed. That is the life list, and it needs no key.
- **A region:** "84 of 412 photographed" with a bar, then *All · Photographed · Missing*. Missing species are cards without a photo, linking to the species' page.
- The search and *Field guide* order work as now; *Latest* and *Most photos* put the missing ones last.

## 5. Continents

eBird is not known to have a list for a continent, so it would be the union of its countries' lists: some 50 requests
the first time for Africa or Europe. That is too slow inside one page load, so it comes last and on its own, if at all
(question Q3).

## 6. Steps

Each is one pull request, small enough for a night.

| Step | What | Done when |
|---|---|---|
| 1 | `ebird.species_list(region)`, migration 0004, `app/checklists.py`: fetch, keep, refresh | tests with a faked eBird cover first fetch, refresh, eBird down with and without an old list |
| 2 | `GET /checklists/{region}` | photographed, missing, unknown and extra species tested; ticks "Regional checklists" if Q3 leaves continents out |
| 3 | Species tab: region picker, count and filter | ticks "Pick a region" and "Life list" |
| 4 | Continents, if wanted: `python -m app.cli fetch-checklists Europe`, then the continent in the picker | ticks "Regional checklists" |

## 7. Decisions

| # | Decision | Alternative |
|---|---|---|
| D1 | Lists kept in the database | In memory, as Near me: a restart would ask eBird again, and nothing works while it is down |
| D2 | Fetched when first opened | All 3,693 countries and regions ahead: a needless load on eBird |
| D3 | Refreshed after 30 days | Only by hand; a region's list gains a few species a year |
| D4 | One answer with everything, filtered in the browser | Filters in the API, a request per click |

## 8. Questions for Matias

- **Q1. Rarities.** Show the full list and say it includes rarities (proposed), or hold the feature until species can be
  ranked by how often they are reported? "Feeling lucky?" needs that frequency too, so a later plan could add it to both.
- **Q2. Missing.** Not photographed *in that region* (proposed), or never photographed anywhere? Missing cards could also
  say "photographed elsewhere".
- **Q3. Continents.** Leave them out for now and reword the roadmap item to "country or region" (proposed), or build step 4?
- **Q4. Terms.** Are you comfortable keeping the lists for 30 days under eBird's terms, or would you rather ask eBird
  first? In memory only, as Near me does, is the fallback.

## 9. Not here

- How likely a species is, or in which season.
- Target lists, alerts and trips.
- Your eBird checklists: that is the CSV import of Phase 4.
