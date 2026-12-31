# Plan 0022: Naming places, and My places

Status: proposed, merging it approves it · Roadmap: [Phase 4](../../ROADMAP.md#phase-4-integrations--polish), "Name a place when you pick it" and "My places" · Date: 2026-12-31

1. When you pick a new place on the map, you can name it there.
2. *My places*, in your profile, lists all your places. Any name can be given or changed there, at any time.

## 1. What happens today

- A new spot starts an "Unnamed place". The map that picks it (plan 0020) doesn't ask for a name.
- The only way to name or rename a place is on its own page, one at a time.
- A named place stays when its last photo leaves, but no page lists it any more.

## 2. Naming a place on the map

The bar at the bottom of the full-screen map says which place the pin is in, and has a name field when it has no name:

| Where the pin is | What the bar shows |
|---|---|
| More than 1 km from all your places | "New place", and a *Name* field |
| In a place without a name | "Unnamed place · 12 photos", and a *Name* field |
| In a place with a name | "Salreu". No field: the photo joins it |

- **The name is optional.** *Use this spot* saves the spot, and the name if you typed one. Without one the place stays
  unnamed, to be named later in *My places*.
- Moving the pin keeps what you typed, while the pin is somewhere without a name.
- The 1 km is the size every place already has (plan 0013).
- The map is the one the Upload tab will use for a whole batch (plan 0020 step 3), so a name can be given there too.

Photos with GPS never go through the map, so their new places start unnamed, as now.

## 3. My places

A *My places* card on the profile page, with how many there are and how many have no name, opens `/profile/places`:

- **Each row:** newest photo, name, region, number of photos, last visit, and a pencil. The photo and name open the
  place's page.
- **The pencil** turns the name into a field, for places with and without a name. Enter or *Save* saves, Escape or
  *Cancel* leaves it as it was.
- **Order:** those without a name first, the latest visited at the top; then the named ones, A to Z.
- **A search** by name, region or country, shown when there are more than a few places.
- Named places without photos are listed too, with "No photos".

The place's own page keeps its *Rename*, with the same field.

## 4. How

- `PATCH /photos/{id}` takes an optional `place_name`, only together with `lat` and `lon`, else 422. The spot and the
  name are saved together or not at all. It names the photo's place only if that has no name, so it never renames one.
- A photo that a merge put in another place stays there when its spot changes (plan 0013). When a name comes with the
  spot, the photo goes to the place at that spot instead: naming it says so.
- `GET /locations` already lists every place, also those without photos. The map uses it to tell which place the pin is
  in. *My places* joins it with `GET /photos/locations`, which has the photos and days.
- Renaming is `PATCH /locations/{id}`, as now.
- `SpotPicker` gives back the spot and the name. The name field moves out of `PlacePage` to be shared.
- No migration.

## 5. Steps

One pull request each, each with its tests (100% coverage, as CI asks) and useful alone:

| Step | What |
|---|---|
| 1 | Naming a place on the map (§2): API and `SpotPicker` |
| 2 | *My places* in the profile (§3); README and a screenshot |

## 6. Decisions to confirm

| # | Proposed | Alternative |
|---|---|---|
| D1 | The name is optional on the map | Required for a new place: none is left unnamed, but it's in the way when you only want to fix a position |
| D2 | A page of its own, opened from the profile | The whole list inside the profile page, which pushes the settings far down |
| D3 | *Merge* on a place's page stays as it is, and *My places* has none | Take it off the place's page too |

## 7. Not here

- Suggested names, such as the nearest town.
- Merging, deleting or moving places in *My places*.
- Removing a name: it can only be changed to another.
