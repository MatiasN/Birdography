# Plan 0021: Your favourite photo of a species

Status: proposed, merging it approves it · Roadmap: [Phase 4](../../ROADMAP.md#phase-4-integrations--polish), "Your favourite photo of a species" · Date: 2026-12-31

You choose which of your photos stands for a species. Plan 0012 left this for later (its D2).

## 1. What happens today

A species' thumbnail is always its newest photo. One query decides it, `photos.taken_by_species`, for the Species tab,
the Catalogue's *Species* view, the checklists and Near me. So the last blurry shot of a robin replaces the good one.

## 2. Choosing it

- In a photo's details, each of its species gets a **star**: *Use as the picture of European Robin*. Filled means it is
  the favourite. Pressing it again goes back to the newest photo.
- **One favourite per species**: starring another photo moves the star. It is saved at once, like the species.
- A photo of two species has a star for each, and can be the favourite of one, both or neither.
- On the species' page, every tile has the star in its corner, to choose without opening the photo (asked for on
  2027-01-01; before, only the favourite's had one, as a mark). The photos stay in date order.
- Without a favourite, the newest photo is shown, as now.

## 3. When the favourite can't be shown

| Case | What the thumbnail shows |
|---|---|
| The list is filtered (a region's checklist, a place or dates in the Catalogue) and the favourite isn't in it | The newest photo that is in it (D1) |
| The favourite goes to the trash | The newest; the favourite again if it is restored |
| The species is taken off that photo | The newest; the favourite again if the species is put back |
| The photo is deleted for good | The newest |
| A hand-added species is merged into another | Its favourite moves along, unless you already have one for the other |

## 4. How

**Storage.** A new table, `species_favourites`: `user_id`, `species_id`, `photo_id`, with the first two as its key, so
there can't be two. A row goes when its account, species or photo is deleted for good (`ON DELETE CASCADE`). One
migration, which changes no existing data.

Not a column on `photo_species`: saving a photo's species writes those links anew, which could lose the star, and nothing
there would stop two favourites.

**Reading.** `taken_by_species` picks the favourite when it is among the matching photos, else the newest. A favourite
that no longer applies is simply not found, so the trash and species changes need no code of their own. The checklists
and Near me follow without a change.

**API.**

| | |
|---|---|
| `PUT /photos/{id}/favourite/{species_id}` | make it the favourite; 400 if the photo doesn't show that species |
| `DELETE /photos/{id}/favourite/{species_id}` | back to the newest; nothing happens if it wasn't the favourite |

Both answer with the photo. Photos gain `favourite_of`, the ids of the species they are the favourite of, read with one
query per page of photos.

**Browser.** The star goes in the species list of `PhotoDetail.tsx`, the mark in `PhotoTile.tsx`, shown only on the
species' page. When the star moves, the photo that had it is updated in the list too.

**Merging.** `species.merge` moves the favourites, for every account, before it moves the photos.

## 5. Steps

| Step | What |
|---|---|
| 1 | Table, migration, `taken_by_species`, the two endpoints, merging; CONTRIBUTING |
| 2 | The star in a photo's details and on the species' page; README |

One pull request each, with tests. It doesn't depend on plan 0020, but step 2 and its `SpotPicker` step both change
`PhotoDetail.tsx`, so not at the same time. Plan 0019 step 2 also adds a migration: the later of the two takes the next
number.

## 6. Decisions to confirm

| # | Proposed | Alternative |
|---|---|---|
| D1 | In a filtered list, only a photo that matches can be the picture | The favourite everywhere: always the picture you chose, but the checklist of Spain could show a robin from Portugal as the one you photographed there |
| D2 | One favourite per species | Any number of starred photos, one of them the picture: more like an album, and a filter for it would follow |

## 7. Not here

- A favourite for a place, whose picture is the newest photo as well. The same could be done later.
- Choosing how the thumbnail is cropped: cards show the middle of the photo.
- Starring while uploading.
