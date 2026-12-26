# Plan 0017: Hardening before Phase 3 continues

Status: approved, all steps built (in one pull request) · Roadmap: [Phase 2.5](../../ROADMAP.md#phase-25-hardening) · Date: 2026-12-26

A review of all the code: security, robustness, speed, repeated and dead code. Only what was confirmed is here: each
problem was reproduced against a real database, server or browser build, or measured, unless it says "by reading".

The code is in good shape. A duplicate finder found no repeated blocks in the frontend, and the dead code scanners
found nothing worth removing. What it lacks is care at the edges: odd files, odd requests, and other services failing.

## 1. Steps

One pull request each, in this order, each small enough for one night. Every fix comes with a test that fails without
it, where a test can reach it (nginx can't be, see step 5). Behaviour that isn't named here stays the same.

| Step | What |
|---|---|
| 1 | The server stays up: database connections, login |
| 2 | An odd file never fails an upload, nor breaks the photo list |
| 3 | Wrong requests get a 4xx answer, not a 500 |
| 4 | GBIF and eBird failing; the code the Near me and checklist pages share |
| 5 | The app's files: compressed, kept by browsers, 404 when missing |
| 6 | Pages say when something failed |
| 7 | `photos.py` split |

## 2. Step 1: the server stays up

- **Connections held during downloads.** FastAPI ends `get_db` only after the whole answer is sent, and after its
  background tasks. So a slow download keeps a database connection, and the pool has 15: with 15 slow downloads every
  other request hangs. `DB = Annotated[Session, Depends(get_db, scope="function")]` in `app/db.py` ends it before
  sending. Measured: 15 connections held before, none after. The existing backend tests pass with it.
- **Connections held while waiting for GBIF or eBird**, up to 20 seconds each. End the transaction before asking
  (`usual._kept`, `near.near`).
- **Login emails have no length limit**, and the throttle keeps each failed one in memory for 15 minutes. Limit them
  to the column's 320 characters, in `Credentials`. In nginx, only `/api/photos` needs the large body limit
  (`CLIENT_MAX_BODY_SIZE`); 1 MB is plenty for the rest.
- **Login tells which emails have an account**, by its answer time: 56 ms with an account, 5 ms without, because the
  password is only hashed when there is one. Check it against a fixed hash when there is none, or it is in the trash.

## 3. Step 2: an odd file never fails an upload

An upload is meant to be kept whatever its metadata says (CONTRIBUTING, *Metadata*). These get a 500 instead:

- **Values that don't fit their column**: ISO, shutter time, aperture, focal length; long camera and lens names; a UTC
  offset of a day or more; a position that isn't a number. In `exif.parse`, numbers out of range become None and long
  names are cut. A position outside ±90 and ±180 counts as none.
- **Tags that are infinite numbers**, which JSON can't hold: ExifTool writes a text such as "1e999" as a number. Keep
  them as text in `photos.exif`.
- **Dates near year 1.** The worst one: with a time zone the date falls before year 1, which PostgreSQL stores and
  Python can't read back. The photo is saved, and then every list with it in it fails. A date before 1800 counts as no
  date, and `PATCH /photos/{id}` answers 422 to one.
- **Damaged pictures.** Pillow raises more than `DECODE_ERRORS` lists (`SyntaxError`, `TypeError`, `struct.error` were
  seen with damaged files). `derivatives.dimensions` and `_jpeg` should treat any `Exception` from decoding as "can't
  be read".
- **Very large pictures.** `MAX_IMAGE_PIXELS = 200_000_000` is said to refuse anything larger, but Pillow only warns
  up to twice that. A 4.7 MB PNG of 361 megapixels took 2.9 GB of memory. Set it to half, so that 200 megapixels is
  the real limit. `exif_transpose(image, in_place=True)` also saves a full copy of every picture: 1.5 GB instead of
  2.9 for that one.

## 4. Step 3: wrong requests get a 4xx

These answer 500 now:

- Text longer than its column, or a number too large for it: `POST /species`, `POST /auth/register`. An empty email
  can register, too; ask for something with an `@`.
- `limit` and `offset` below 0, or huge, in `GET /photos` and `GET /species`; a huge id in an address.
- `date_to=9999-12-31`, whose next day doesn't exist.
- A NUL character in any text (names, searches, filters, the login email): PostgreSQL refuses it.

Limits on the models where there is a natural one. For the rest, one handler for SQLAlchemy's `DataError` in `main.py`
that answers 422 and logs it.

Also in this step:

- **Any account can delete any species**, one of the built-in list included, and it goes from everyone's photos.
  `DELETE /species/{id}` should follow the rule merging has: 400 for a species of the list. One added by hand can be
  deleted unless another account's photos show it (409). No page uses this endpoint yet.
- **Searching for a backslash**: `GET /species?q=` doesn't escape it, while `GET /near/regions` does. One helper in
  `app/db.py` for "contains" and "starts with", used by both.

## 5. Step 4: other services, and what the pages share

- **A dropped connection answers 500** instead of 502, and an old answer that is kept isn't used, though that is what
  it is for. `urlopen` lets some errors through as they are (`ConnectionResetError`, `http.client.HTTPException`).
  `gbif._get` and `ebird._get` are nearly the same: one `fetch_json` in `app/sources/__init__.py` that turns every
  such error into a `SourceError`, with each source's own messages for the codes it knows.
- **"The user's photos of each species"** is worked out in three places (`near.near`, `near.likely`,
  `checklists.checklist`), each calling the endpoint function `list_photographed_species` and picking its answer
  apart. Move the query to a plain function giving, by species id, the number of photos and the cover; the endpoint
  and the three use it. The region picker and *Feeling lucky?* will need it as well.
- Text that is out of date: the comment on `BRANDS` in `exif.py` names a migration that is gone, and in CONTRIBUTING's
  *Metadata* a paragraph about the ExifTool process sits between "To read them again" and its command.

## 6. Step 5: the app's files

In `frontend/nginx.conf.template`:

- **Compress them.** Only JSON and HTML are now, so the app's main script is sent as 537 kB instead of 172, and its
  styles as 63 instead of 12. Add JavaScript, CSS and SVG to `gzip_types`.
- **Let browsers keep `/assets/`** for a year (`immutable`): their names change with their content. `index.html` must
  be checked every time (`no-cache`), so an update is seen at once.
- **A missing file in `/assets/` answers 404.** Now it gets `index.html` with a 200, so a tab left open across an
  update fails in a confusing way when it loads a page's script.
- **Two headers on everything**: `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: frame-ancestors
  'none'` so other sites can't put the app in a frame. An `add_header` in a `location` drops those of the `server`
  block: repeat them there.

CI's `deploy` job builds and starts this image. Check the headers with `curl` on a stack of your own as well.

## 7. Step 6: pages say when something failed

With the backend restarting or the connection lost:

- **The whole app is a blank page** when `/auth/me` fails with anything but a 401 (`Layout.tsx`). Show a message and a
  *Try again* button.
- **The map shows nothing**, without a word, when its points don't load (`MapPage.tsx`).
- **"No such species … merged into another one, or deleted"** is what the Species page says to any API error, a 502
  included; the Place page does the same, by reading. Only a 404 or a 422 means that.
- **An open photo is dropped from the address** on any error (`MapPage`, and by reading `usePhotoList`), and a species
  from the Catalogue's filter (by reading). Same rule: only when it is really gone.
- **A page's script that can't be loaded** ends in React Router's own error screen (by reading). Add an `errorElement`
  to the routes, with a *Reload* button.
- **Picking a spot after moving the map around the world** gives a longitude past 180, which the API refuses (by
  reading). Use `latlng.wrap()` in `PhotoDetail`, as `NearMap` does.

`SpeciesPage` and `PlacePage` each repeat what `useAnswer` does (ask, ignore a late answer, keep the error): use it
there. If this grows past one night, the last two bullets can be a second pull request.

## 8. Step 7: `photos.py` split

At 670 lines it is by far the largest file of the backend, and does three jobs. Move the storing of an upload
(`ingest`, `Rejected`, the companion) to `app/ingest.py`, and the shapes other files import from it (`SpeciesBrief`,
`RegionOut`, `PlaceBrief`, `PlaceOut`) to `app/shapes.py`. Only moves: no change in behaviour, and the seeder and the
tests change only their imports.

## 9. Looked at, and left alone

| What | Why |
|---|---|
| Opening another site after login through `next=` | React Router refuses such addresses; tried in a browser |
| Queries per thumbnail (4) | The whole photo takes 2.4 ms, only its files 0.8 |
| Reading `photos.exif` for lists | 8 ms for a page of 60 photos |
| Species search without an index | 24 to 89 ms over 11,000 species |
| `mypy` | On the roadmap already, under *Under the hood* |
| A full Content-Security-Policy | Worth having, but map tiles and the styles Radix adds need trying in a browser: not a night's work alone |
| Login counters in memory | On the roadmap already, with more than one worker |
