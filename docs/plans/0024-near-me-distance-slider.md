# Plan 0024: A distance slider in Near me

Status: proposed, merging it approves it · Roadmap: [Phase 4](../../ROADMAP.md#phase-4-integrations--polish), "Distance slider in Near me" · Date: 2027-01-01

The distance in Near me becomes a slider from 1 to 50 km, in place of the three buttons 10, 25 and 50 km. It applies to
*Usual*, *Seen lately* and *Feeling lucky?*, which share it today.

## 1. What a small distance gives

The API already takes any whole number of kilometres from 1 to 50. The question is what there is to show. Reports on GBIF
for April, asked as the app does, on 2027-01-01:

| Around | Within | Reports | Species | Of the most reported one | "Very likely" today |
|---|---|---|---|---|---|
| Lisbon, centre | 1 km | 1,750 | 67 | 161 | 18 |
| | 2 km | 7,871 | 88 | 763 | 11 |
| | 25 km | 158,724 | 274 | 7,392 | 27 |
| Ludo, Faro | 1 km | 137 | 60 | 6 | 36 |
| | 2 km | 6,744 | 192 | 177 | 51 |
| | 25 km | 54,228 | 240 | 1,690 | 51 |
| Salreu | 1 km | 104 | 41 | 7 | 23 |
| | 2 km | 9,719 | 155 | 291 | 52 |
| Inland Alentejo | 1 km | 1 | 1 | 1 | 1 |
| | 2 km | 38 | 25 | 4 | 25 |
| | 5 km | 862 | 109 | 41 | 30 |

- **Birdwatchers report from a hotspot's one point, not from where the bird was.** Ludo goes from 137 reports to 6,744
  between 1 and 2 km, because its hotspot's point is just outside the first circle.
- **With few reports the levels mean nothing.** They compare a species with the most reported one. At 1 km in Ludo that one
  has 6 reports, so any species seen twice is "very likely".
- **GBIF refuses too many questions at once**: three together were enough. So a slider can't ask at every step.

## 2. The slider

- **Stops:** 1, 2, 3, 4, 5, 7, 10, 15, 20, 25, 30, 40 and 50 km. Fine where it matters, and each one is easy to hit with a
  finger, which 50 wouldn't be.
- The distance is written beside it: "Within 5 km".
- **While you drag,** the number and the circle on the map follow. The list is asked for once, when you stop.
- The arrow keys move it one stop.
- It gets a row of its own on a phone, with the month or the days under it.
- The address keeps it (`radius=5`), as now. One drag is one step for the back button.
- **It opens at 2 km** (D1), not at 25 as now. A saved link that doesn't name a distance, because it was 25, opens at 2 too.

The map zooms so that the circle fills it, at any distance.

## 3. When there are few reports

When the most reported species has **fewer than 20 reports** (D2), *Usual* shows the species in one list, the most reported
first, without *Very likely*, *Likely* and the others. Above it: "Few reports within 2 km, so this can't say how likely each
is.", with a button to look within the next distance: **Try 3 km**. An area without any reports gets the same button.

At 2 km, where it opens, the three places with a hotspot above have enough reports; inland Alentejo doesn't. There, each
press of the button goes one stop further, until there is enough to go by.

*Feeling lucky?* still picks from the list, but doesn't say how likely the bird is.

In *Seen lately* each row is a real sighting, so nothing changes but the distance.

## 4. Where it looks from

Positions are rounded to about a kilometre before they leave the browser, so that nobody is told where you are. The middle
of the circle can be up to 700 m from you. At 25 km that doesn't matter; at 1 km it can leave out a spot beside you. This
stays (D3), and the pin shows where it really looks from.

## 5. How

- **Slider:** a plain `<input type="range">` over the list of stops, with its text for screen readers ("5 km"). It works by
  touch and keyboard already, and needs no new package.
- **Asking once:** the place in the list changes at once; the address, and so the request, 400 ms after the last change.
- **Map:** `NearMap` is made anew for every distance today, with a zoom for each of the three. It will stay, and fit the
  circle instead.
- **API:** `GET /near/likely` answers `likely: null` for every species when there are too few reports, so the rule is in one
  place. `radius` stays as it is.
- **Kept answers:** one per place, distance and month, as now. Thirteen distances instead of three make more rows, each
  small.
- An address with a distance that isn't a stop (`radius=12`) goes to the nearest one.
- No migration.

One pull request, with its tests (100% coverage, as CI asks), CONTRIBUTING and the Near me screenshots.

## 6. Decisions to confirm

| # | Proposed | Alternative |
|---|---|---|
| D1 | It goes down to 1 km and opens at 2 km. Chosen by Matias on 2027-01-01 | Opening at 1 km, where many places start almost empty, or at 25 km, as now |
| D2 | Under 20 reports of the most reported species, no levels | Levels always, with a warning: simpler, but they would be wrong |
| D3 | The position stays rounded to about a kilometre | The exact position under 5 km: a truer circle, but GBIF and eBird would be told where you are |

## 7. Not here

- More than 50 km, which is eBird's limit.
- Miles.
- Remembering the last distance between visits: only the address keeps it.
