# Plan 0018: Stats on the profile page

Status: proposed, merging it approves it · Roadmap: [Phase 3](../../ROADMAP.md#phase-3-gap-tracking), "Stats on the profile page" · Date: 2026-12-29

What your photos add up to, in the space left for it on the profile page (plan 0007 §5.1), above the settings.

## 1. What it shows

| Card | What |
|---|---|
| Totals | Species, photos and places, each a link: to the Species tab, the Catalogue and its Places view |
| Year by year | One row per year, newest first: a bar and "12 new species · 87 in all · 1,340 photos". The year opens the Catalogue on its photos |
| Families | The families with most species: a bar, "9 species · 210 photos". The first 10, and a button for the rest |
| Places | The 5 places with most photos: name, region, photos and species. Each opens its page |

An account without photos sees none of these cards, only the settings as now. When the stats can't be loaded, a message
takes their place and the settings still work.

## 2. How things are counted

The numbers must agree with those of the Catalogue and the Species tab, so the rules are theirs:

- Photos and species in the trash don't count. A photo of two species counts for both, and for both families.
- **A new species** belongs to the year of its first photo, on the camera's clock. Uploading an older photo later moves
  it back.
- **Without a date**, a photo is in the totals but in no year, and so is a species with no dated photo. A line under
  the years says how many, so the numbers can be added up.
- **A year without photos** has no row. One camera with its clock at 1980 would otherwise add 45 empty ones.
- **Places** are those with photos, named or not, as in the Catalogue. A photo without a place is in none.
- **Without a family** (a species added by hand) goes in a last row, "No family".

## 3. API

`GET /stats`, in a new `app/stats.py`, with no filters. It has only what the page shows, so it stays small however
many photos there are:

```json
{
  "photos": 1893, "species": 87, "places": 41,
  "undated": {"photos": 3, "species": 1},
  "years": [{"year": 2026, "photos": 1340, "new_species": 12}],
  "families": [{"family": "Ardeidae", "photos": 210, "species": 9}],
  "top_places": [{"location": {}, "photos": 320, "species": 45}]
}
```

- No migration: everything is in the tables already, and nothing is stored or cached.
- `photos.taken_by_species` already gives each species with its photos and first day, which is enough for the new species
  of each year. A family's photos need their own query, since adding up its species would count a photo of two herons twice.
- The places come from the query of `GET /photos/locations`, moved to a plain function as `taken_by_species` was.

The three existing endpoints could almost do it in the browser, but none has the photos of each year or the families,
and the page would load every species and place to show a few.

## 4. The bars

Plain HTML in the theme's colours, no chart library: a list whose rows have their numbers as text, with a bar behind
that screen readers skip. It fits a phone, works in light and dark, and needs nothing on hover.

## 5. Steps

One pull request each, in this order, each with its tests and useful alone:

| Step | What |
|---|---|
| 1 | `GET /stats` with the totals, and the Totals card with its loading, error and empty states |
| 2 | `years` and `undated`, the bars, and the Year by year card |
| 3 | `families` and `top_places` with their cards; README and CONTRIBUTING; the roadmap item ticked |

Step 3 can be split in two if it grows. Steps 2 and 3 time the endpoint on a dev stack with 10,000 photos
(`scripts/dev.sh seed`), to confirm that nothing needs caching.

## 6. Decisions to confirm

| # | Proposed | Alternative |
|---|---|---|
| D1 | Progress by year | By month too, with a switch: more to see in a first year, and more to build |
| D2 | New species and photos in the same row, the bar for new species | A chart of the life list's running total: prettier, but harder to read on a phone |
| D3 | Families by their scientific name ("Ardeidae"), the only one the species list has | English names ("Herons"), which need another column in the list and a migration |
| D4 | Families ranked by your species, without how many exist | "9 of 74 species": more of a gap tracker, but worldwide numbers look hopeless for most families |
| D5 | Photos decide the top places | Species decide: finds the richest places rather than the most visited |

## 7. Not here

- Stats of a region or of one year: the checklists and the Catalogue's filters answer most of that.
- Cameras, lenses and settings used.
- Sharing the stats, or comparing accounts.
