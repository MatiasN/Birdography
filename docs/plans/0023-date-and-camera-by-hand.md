# Plan 0023: A date and a camera for photos that have none

Status: proposed, merging it approves it · Roadmap: [Phase 4](../../ROADMAP.md#phase-4-integrations--polish), "Date and camera by hand" · Date: 2027-01-01

Scans, screenshots and photos that came through a chat app often lost their metadata. Two things to fill in yourself:

1. The **date** of a photo without one.
2. The **camera** of a photo without one.

## 1. What happens today

| | Date | Camera |
|---|---|---|
| Details show | "No date" | nothing: the row is left out |
| In the app | can't be set | can't be set |
| In the API | `PATCH /photos/{id}` takes `taken_at_local` and marks it "set by you" | nothing |
| What the photo misses | it sorts last, is in no year of the profile's stats, and no date filter finds it | no camera filter finds it |

There is also no way to list the photos that miss one.

## 2. The date

- *Taken* says "No date", with an **Add date** button. It opens a date field and a time field in the row, with *Save* and
  *Cancel*, like naming a place.
- **The time is optional** (D1). Without it the details show only the day.
- Afterwards the row says "· set by you", as it can now, with a pencil to change it and *Remove* to go back to no date.
- A day in the future is refused, in the field.
- The time is the one on the clock where the photo was taken. The time zone comes from its position, when it has one.
- A photo whose camera recorded a date shows no button (D2).

The photo then counts everywhere by that day: order, date filter, stats, first and last day of its species and place. It
can also become the newest photo of its species, so its picture, unless you starred another (plan 0021).

## 3. The camera

- A photo without a camera gets a *Camera* row: "Unknown", with an **Add camera** button.
- It lists **the cameras you already have**, most used first. One tap saves it.
- *Another camera* opens two fields, *Brand* and *Model*; one of them is enough. Brands are written as everywhere else:
  "NIKON" becomes "Nikon".
- Afterwards: "Nikon Z 8 · set by you", with the same pencil and *Remove*.
- Only the camera. Lens and settings stay as the file has them.
- A photo whose file names a camera shows no button (D2).

## 4. Finding them

Two more choices in the Catalogue's filters: **Without a date** under the date, and **Unknown camera** under the camera.
They go in the address like the others, and the bar counts what is left.

A photo that gets its date leaves that list when it is loaded again, not under your eyes.

## 5. How

**Date.** `PATCH` works, with two gaps to close:

- A date typed for a photo that had none gets no time zone, even when the photo has a position. It has to be looked up
  from the position, as for a camera's date; and a position given later has to do the same. Now a later position never
  touches a date set by hand.
- A day without a time needs saying so: a new column `taken_time_known`, true for every photo there is. Such a photo is
  stored at 12:00, which keeps its day right in any time zone, and the API answers with the flag so 12:00 is never shown.

**Camera.** `PATCH` takes `camera_make` and `camera_model`, together; both null goes back to what the file says. They go
through `exif.camera`, which already tidies brands. A new column `camera_manual` marks them, and `reread-metadata` keeps
them, as it does dates and positions: today it would write the empty camera over them.

**Filters.** `GET /photos` and the others with filters take `dated` and `has_camera`, like `located`. `dated=false`
doesn't go with a date range, nor `has_camera=false` with a camera: the filter bar lets you pick only one.

The original file is never changed.

## 6. Steps

One pull request each, each with its tests (100% coverage, as CI asks) and useful alone:

| Step | What |
|---|---|
| 1 | The date (§2): migration, API, the row in the details, *Without a date* |
| 2 | The camera (§3): migration, API, the row in the details, *Unknown camera*; README |

Plan 0019 step 2 also adds a migration: whichever is merged later takes the next number.

## 7. Decisions to confirm

| # | Proposed | Alternative |
|---|---|---|
| D1 | The time is optional; without it only the day is shown | Always ask for a time: no new column, but for an old scan you would have to make one up |
| D2 | Only for photos that have none, as you asked | Any photo, which would also fix a camera whose clock was wrong. The API allows it for dates already; the risk is changing a right one by mistake |
| D3 | One photo at a time, in its details | Several at once: the Catalogue can't select photos yet, so that is a plan of its own. It would suit a folder of scans better |

## 8. Not here

- Setting them in the Upload tab, before sending. The same fields could go there later, for a batch.
- Guessing the date from the file's name (`IMG_20190514.jpg`) or from when the file was changed.
- A date you only half know: "May 2009", or just a year.
- Lens, ISO and the other settings by hand.
- Writing them into the file.
