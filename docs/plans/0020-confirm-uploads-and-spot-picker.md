# Plan 0020: Confirm before upload, and a full-screen map to pick a spot

Status: proposed, merging it approves it · Roadmap: [Phase 4](../../ROADMAP.md#phase-4-integrations--polish), "Confirm before upload" and "Full-screen map" · Date: 2026-12-31

Three changes:

1. The Upload tab saves nothing until you confirm, one photo at a time or several together.
2. In a photo's details, clicking the map opens it full screen, with a search and your earlier places.
3. In the Upload tab, a spot can be picked for every photo in the batch, for the ticked ones, or for one.

## 1. What happens today

- A file starts uploading as soon as it is dropped, two at a time. Species can be changed before its turn comes, which
  for the first two is never.
- A file can't be taken out of the list before it is sent.
- A photo's position is picked on a 224 px high map in its details: a click drops a marker, *Use this spot* saves it.
  There is no search, and on a phone the map is hard to move around in.
- The Upload tab has no position at all. `POST /photos` takes the files and species only.

## 2. Confirming uploads

A dropped file stays in the browser, in a new state before today's `waiting`: `draft`. Confirming it makes it
`waiting`, and from there the queue works as it does now.

The page has two lists:

| List | Rows | Actions |
|---|---|---|
| **To confirm** | Drafts, each with a checkbox, its species and spot | *Confirm* and *Remove* on each row |
| **Uploads** | Waiting, uploading, done and failed | As now: progress, *Open*, *Retry* |

- **Several at once.** Above the first list: *Select all* (half-ticked when only some are), "3 selected", *Confirm 3*
  and *Remove*. While something is selected this bar stays in view, on a phone just above the tab bar.
- **RAW+JPEG pairs.** A pair that looks like two shots can't be confirmed until you keep or separate it. *Confirm* for
  a selection sends the others, leaves that pair in the list and says so.
- **Later files join earlier ones** as today: a JPEG still pairs with its RAW while the RAW is a draft.
- **Batch species** go to every draft and to files added later.
- **Files over the size limit** go straight to the second list as failed, as now.
- **Retry** sends again without asking for another confirmation.
- **Leaving.** Closing the browser tab with drafts asks first, as it does now with uploads under way. Other tabs of the
  app keep the drafts, and the count on the Upload tab includes them. A phone that closes the browser in the
  background loses them: nothing was sent, so the photos have to be chosen again.

Only `UploadsProvider`, `useUploads`, `Upload.tsx` and the count in `Layout.tsx` change. No change on the server.

## 3. The full-screen map in a photo's details

The small map stays as a picture of where the photo was taken. Clicking or tapping it, or a *Choose on the map* /
*Change* button for the keyboard, opens a new `SpotPicker` over the whole screen:

- **Search** at the top: your named places, then regions and countries, as in Near me (`PlaceFinder`). Picking one of
  your places puts the pin there. Picking a region or country only moves the map.
- **Your places**, listed when the search is empty: the latest visited first, with region and number of photos. They
  are also markers on the map. One tap on either puts the pin there. Unnamed ones are included.
- **The pin** goes where you tap, and can be dragged. It is the one from Near me, moved to a file of its own.
- **Use this spot** at the bottom saves it on the photo and closes. *Cancel*, Escape and the phone's Back button close
  without saving. *Remove my position* stays in the details.

It opens on the photo's position, else on your latest place, else on the default view.

Notes for building it:

- Everything needed is in the API: `GET /photos/locations`, `GET /near/regions` and `PATCH /photos/{id}`.
- An earlier place gives the photo that place's own coordinates, so it always joins that place. These are the position
  of the place's first photo, up to 1 km from where others there were taken (plan 0013).
- Back needs a history entry, pushed on opening, as `usePhotoParam` does for the photo.
- On wide screens the side panel closes on any Escape. It has to ignore one the picker already handled, or both close.
- `SpotPicker` takes a start position and gives back a spot, and knows nothing of photos, so §4 uses it too.

## 4. Spots in the Upload tab

*Changed on 2026-12-31, when it was built: one photo or the ticked ones can get a spot too. It was first planned for the
whole batch only.*

The same `SpotPicker`, with its field to name a new place (plan 0022), opens from three buttons:

| Button | Photos that get the spot |
|---|---|
| *Choose on the map*, under the batch species | Every photo in **To confirm** without one of its own, and files added later |
| *Place*, on a row | That photo |
| The pin in the bar of the ticked photos | The ticked ones |

- Each row shows its spot, by the place's name or its coordinates, with an × to leave it off that photo.
- Changing or removing the batch's spot leaves the ones picked for a photo alone.
- Photos already confirmed keep what they have.
- A place chosen here isn't on the server until its first photo is. The map shows it all the same, with the name typed for
  it, so the next photos can join it.
- A spot replaces the camera's GPS. *Remove my position* in the details brings the GPS back.

On the server, `POST /photos` takes optional `lat` and `lon`: both or neither, in range, else 422. An optional
`place_name` goes with them, as in `PATCH /photos/{id}`. `ingest` stores them as `PATCH` does: a position chosen by you,
the time zone worked out from it when the camera recorded none, and the place found from it. Sending them with the file,
not in a second request, means a photo is never saved half done and no place is started at a position about to be
replaced. No migration.

## 5. Searching for towns

The search in §3 finds your places, regions and countries, not towns: "Aveiro" works as a region, "Salreu" only once
you have named a place so. To go to a village you haven't been to, you would still zoom in by hand.

Proposed: ship a list of towns from [GeoNames](https://www.geonames.org/), `cities500`: about 185,000 towns and villages,
CC BY 4.0, credited in the README. It goes in a table searched by the user's own server, so nothing typed leaves it, and
Near me gets it too. The download is 14 MB; trimmed to names, country and position it should be smaller, to be measured.
Reserves, lagoons and hides are not in it: go to the nearest town, then drop the pin.

The alternative, OpenStreetMap's Nominatim, does know reserves, but every search goes to a third party, which plan 0015
D1 decided against. Its [usage policy](https://operations.osmfoundation.org/policies/nominatim/) also forbids search
as you type, allows at most one request a second for the whole app, and requires attribution and an identifying
User-Agent.

## 6. Steps

One pull request each, in this order, each with its tests (100% coverage, as CI asks) and useful alone:

| Step | What |
|---|---|
| 1 | Confirming uploads (§2); README text and Upload screenshots |
| 2 | `SpotPicker` in a photo's details (§3); photo screenshot on a phone |
| 3 | `lat` and `lon` in `POST /photos`, and the batch's spot (§4); CONTRIBUTING |
| 4 | Towns in the search (§5) |

- Each step is tried on the dev stack at phone and desktop size, and step 2 also on a real phone: Back, dragging the pin,
  and the map under the browser's own bars don't show in the tests.
- Most of the Upload tab's tests expect sending to start by itself. They get a confirm step and keep what they check.
- `scripts/screenshots.mjs` has to press *Confirm* for its uploaded file.
- **Plan 0019 step 3** (`.xmp` files) changes the same files as step 1. It should come after it, and pair an `.xmp` with
  a draft RAW. In the roadmap, these four steps go above it.

## 7. Decisions to confirm

| # | Proposed | Alternative |
|---|---|---|
| D1 | Unconfirmed photos stay in the browser | Upload them at once as drafts and confirm on the server: they survive a closed tab and uploading is over sooner, but files are stored before you say so, and every list, count and map has to leave drafts out |
| D2 | The batch's spot replaces the camera's GPS | Only photos without GPS get it: safer for a mixed batch, but the browser has to read GPS from each format first |
| D3 | Towns from GeoNames, on your own server | No towns, or Nominatim (§5) |
| D4 | Full screen on computers too | A large window there; one more layout to keep |
| D5 | A RAW without its JPEG shows an icon, as now | Show the preview inside the RAW, read in the browser: a step 5, worth it if you upload RAW alone, since you would otherwise confirm without seeing the bird |

## 8. Not here

- Changing the date before uploading. The API can change it, but no page does yet.
- Keeping drafts after the browser is closed.
- Naming a place in the picker: plan 0022 adds that.
