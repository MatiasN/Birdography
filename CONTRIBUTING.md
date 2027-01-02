# Contributing

## Requirements

- Docker with Docker Compose
- [uv](https://docs.astral.sh/uv/) (Python 3.15 is installed by uv if missing)
- Node.js 26 (the current LTS; CI and the Docker image use it too)
- [ExifTool](https://exiftool.org/) when running the backend or its tests outside Docker. CI and the Docker image install the version pinned in `backend/scripts/install_exiftool.py` (currently 13.68); to get the same one locally, run `sudo python3 backend/scripts/install_exiftool.py`, or use `--prefix ~/.local` for a user install. Distribution packages (`apt install libimage-exiftool-perl`, `brew install exiftool`) work too but may be older. To upgrade the pin, change `VERSION` in that script and run it: it stops and prints the new `TAR_SHA256`. It reads all photo metadata and extracts RAW previews; without it uploads still succeed but get neither (`reread-metadata` repairs them later). Tests that need it are skipped when it is missing; `GET /health` reports the version in use.

## Project layout

```
backend/    FastAPI app, Alembic migrations, pytest suite; devtools/ has the dev stack's seeder
frontend/   React + Vite app
docs/plans/ Design plans for roadmap items
scripts/    backup.sh and restore.sh, run on the Docker host; dev.sh, the dev stack
docker-compose.yml       db, backend, frontend
compose.override.yml     dev extras, loaded automatically (backend hot reload)
compose.dev.yml          dev stack extras, loaded by scripts/dev.sh only (the seeder)
.dev/                    the dev stack's settings and photos, created by scripts/dev.sh; not in git
```

## Setup

```bash
cp .env.example .env
```

Set `POSTGRES_PASSWORD` and `SECRET_KEY` in `.env`. Generate each with:

```bash
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

The backend, the CLI and alembic refuse to start while either still contains `change-me` (the `.env.example` placeholders) or `SECRET_KEY` is shorter than 32 characters.

## Running

### Dev stack

The quickest way to a working app: one command starts everything in Docker with a known login and photos
already on the map, apart from any real install on the same machine.

```bash
scripts/dev.sh up
```

Open http://localhost:3001 and log in as `dev@birdography.local` / `birdography-dev`. The first run builds the
images and generates about 100 photos (a minute or so); later runs start in seconds and keep your data. Needs
Docker with Compose and bash; Node.js only for `--vite`. No `.env` needed: the script generates its own secrets.

| Command | |
|---------|---|
| `scripts/dev.sh up [options]` | start (building images), create the dev user, seed photos if it has none, print URLs and login |
| `scripts/dev.sh info` | URLs, login, number of photos, where the settings are |
| `scripts/dev.sh seed [options] [--replace]` | add photos; `--replace` deletes the dev user's photos first |
| `scripts/dev.sh reset [options]` | delete the dev database and photos and start over (`up` with a fresh database) |
| `scripts/dev.sh down [--volumes]` | stop; `--volumes` also deletes the dev database |
| `scripts/dev.sh logs [service]` | follow the logs |
| `scripts/dev.sh <anything else>` | passed to `docker compose` for the dev stack, e.g. `scripts/dev.sh exec backend python -m app.cli verify-files` |

Options of `up` and `reset`. They are saved to `.dev/config.env`, so later commands keep them without repeating:

| Option | Default | |
|--------|---------|---|
| `--docker` / `--vite` | `--docker` | everything in Docker, or the frontend with Vite hot reload (see below) |
| `--data-dir DIR` | `.dev/photos` | photo files; must be empty or created by the script |
| `--http-port PORT` | 3001 | web UI (docker mode) |
| `--api-port PORT` | 8001 | API, `/docs` at `http://localhost:PORT/docs` |
| `--db-port PORT` | 5433 | PostgreSQL, for psql or a database client |
| `--vite-port PORT` | 5174 | Vite (vite mode) |
| `--auto-ports` | | move each port that is taken to the next free one, instead of stopping |
| `--user EMAIL` | `dev@birdography.local` | dev login |
| `--password PASSWORD` | `birdography-dev` | at least 10 characters |
| `--photos N` | 100 | photos to seed into an empty account; 0 for none |
| `--region NAME` | `portugal` | where hotspots are: `portugal`, `iberia`, `europe`, `world`, or a box `lat1,lon1,lat2,lon2` |
| `--hotspots N` | 15 | spots photos gather around, a few busy and many quiet |
| `--same-spot-pct N` | 5 | % of photos exactly on one of the 3 busiest hotspots, which never split on the map |

`seed` takes `--photos`, `--region`, `--hotspots` and `--same-spot-pct` for that run only, without saving them.
`up` seeds only an account without photos, so `up --photos 2000` on a seeded stack changes nothing: use
`seed --photos 2000` to add, or `reset --photos 2000` to start over.

Ports default to one above a real install's (3000, 8000, 5432, 5173), so both run side by side. Before starting,
`up` checks every port it will publish and stops on a taken one, naming the option to change; ports the dev
stack holds itself count as free.

**Vite mode.** `scripts/dev.sh up --vite` starts the database and the backend in Docker, then runs `npm run dev`
in the foreground on `--vite-port`, proxying `/api` to the dev backend; it runs `npm ci` first when needed. Ctrl-C
stops Vite only; the containers keep running until `scripts/dev.sh down`. The backend reloads on code changes in
both modes. `--docker` switches back.

**Settings file.** `.dev/config.env` is created on the first run with every setting and a comment on each. The
ones without an option are only set there:

| Setting | Default | |
|---------|---------|---|
| `DEV_BIND_ADDRESS` | `127.0.0.1` | `0.0.0.0` to try the app from a phone on your network. The dev password is public, so only on a network you trust |
| `DEV_PROJECT` | `birdography-dev` in a folder named Birdography, `birdography-dev-<folder>` in any other | Compose project; containers and the database volume are named after it. Unique per checkout, so worktrees don't share a stack |
| `SEED_SPREAD_KM` | 1.5 | how far photos land from their hotspot (standard deviation) |
| `SEED_NO_GPS_PCT` | 5 | photos without GPS, to place on the map by hand |
| `SEED_YEARS` | 3 | photos are dated over this many past years |
| `SEED_IMAGE_PX` | 1600 | long side of the generated JPEGs; larger is slower and takes more disk |
| `SEED_RANDOM` | 42 | random seed: the same value gives the same photos |
| `POSTGRES_PASSWORD`, `SECRET_KEY` | random | generated once. The database takes its password only when it is created: if you change it, `up` says so, and `reset` starts over with the new one |

The file is also the backend's env file, so any backend setting from [Settings](#settings) can be added there
(`ALLOW_REGISTRATION=true`, `MAX_UPLOAD_MB=5`…) and applies on the next `up`. One `KEY=value` per line, without
quotes or spaces. Delete the file to go back to the defaults; delete `.dev/` entirely, after `scripts/dev.sh down
--volumes`, to remove every trace.

**The photos.** Each one is a JPEG made on the spot from one of the 14 real bird photos in
`backend/devtools/samples/` (credits in its `CREDITS.md`): a random crop, sometimes mirrored, tagged with the
species it shows (about 8% are left untagged, to identify), with EXIF for GPS, date, camera, lens and exposure. The
photo's number is in its file name (`dev-00137.jpg`) and EXIF description. Cameras are the bodies of the RAW test
fixtures, so the camera filter has choices. About half record their UTC offset; the others get it from their
position, as photos from older cameras do. They go through the same code as an upload (`photos.ingest`), so
metadata, time zones and thumbnails are what a real upload would give. Photo number *n* is always the same image at
the same place for a given `SEED_RANDOM`, which helps reproduce a bug. Expect about 0.2 s and 200 KB per photo.

**Isolation and safety.** The dev stack has its own Compose project, database volume, settings file and photo
folder, and publishes only on `127.0.0.1` by default, so it never touches a real install's `.env`, `db-data` or
`./data/photos`. `reset` empties only a folder with the script's `.birdography-dev` marker in it, and `up` refuses a
non-empty folder without one, so `--data-dir` can't be pointed at a real photo library by mistake. The seeder
(`backend/devtools/seed.py`) is not in the production image and refuses to run without `BIRDOGRAPHY_DEV=1`, which
only `compose.dev.yml` sets.

Everything the script creates is under `.dev/`, which git ignores: settings, secrets and photos stay on your
machine.

The rest of this section is the manual way, with the real `.env`.

### Everything in Docker

```bash
docker compose up -d --build
```

| Service  | URL                        |
|----------|----------------------------|
| Frontend | http://localhost:3000      |
| API      | http://localhost:8000/docs |
| Database | localhost:`POSTGRES_PORT`  |

`compose.override.yml` is picked up automatically: it reloads the backend on code changes and publishes the API and the database, on `127.0.0.1` only. Use `docker compose -f docker-compose.yml up` to run as in production, where only the frontend is published (on `BIND_ADDRESS:HTTP_PORT`) and the API is reached through it at `/api/`.

The backend runs as `PUID:PGID` (default 1000:1000) and the frontend's nginx as the unprivileged `nginx` user. The backend image's entrypoint (`backend/fix-permissions.sh`) starts as root only to hand the photo directory (`UPLOAD_DIR`, default `./data/photos`) to `PUID:PGID`, then runs the server as that user. A directory Docker just created as root, files written by an older image that ran as root, or a library copied from elsewhere all just work. Only entries owned by someone else are changed, so on later starts it changes nothing, and symlinks are changed themselves, never their targets. `docker compose exec backend …` bypasses the entrypoint and runs as root, but `python -m app.cli` switches to `PUID:PGID` before doing anything, so its files belong to the backend too; for anything else use `exec -u 1000 backend …`. Set `PUID`/`PGID` to your own `id -u`/`id -g` to keep the files owned by your host user. Started without compose (`docker run`), the backend still stops at startup with the `chown` command to run if the directory isn't writable.

### Frontend with hot reload

Run the database and backend in Docker, and the frontend with Vite:

```bash
docker compose up -d db backend
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. Vite proxies `/api` to `http://localhost:8000` (override with `API_URL`).

### UI components

The [shadcn/ui](https://ui.shadcn.com) components in `frontend/src/components/ui/` are copies we own and edit; only
the parts in use are kept, since the coverage gate measures them like the rest. The shadcn CLI is not a
dependency. To add a component, or a part removed earlier, run it with a pinned version from `frontend/`:

```bash
npx shadcn@4.23.0 add popover
```

Then run Prettier and oxlint over the new file, and copy any `@custom-variant` it relies on from shadcn's
`tailwind.css` into `src/index.css`.

### Screenshots and designs

`docs/screenshots/` holds the README's screenshots of the real app. `scripts/screenshots.sh` retakes them from the
running dev stack (`scripts/dev.sh up`) with the official Playwright Docker image, so no browser is installed on
the host; it reads the stack's address and login from `.dev/config.env`. With names
(`scripts/screenshots.sh near-me`) it takes only those, in every version. The Upload screenshots upload three small JPEGs to the dev account each run, the
Places ones name some of its places. The Near me ones show real data from GBIF, which needs no key.

`docs/design/` holds the mockups the Phase 1.5 pages were agreed on (plan 0007); they are frozen there, the HTML they were rendered from is gone (plan 0008 D13).

### Backend outside Docker

```bash
docker compose up -d db
cd backend
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload
```

## Settings

In `.env` or the environment. A test (`tests/test_config.py`) fails when a backend setting is missing from this table or from `.env.example`.

**Required**

| Setting | |
|---------|---|
| `POSTGRES_DB`, `POSTGRES_USER` | database name and role, also used by the `db` container to create them |
| `POSTGRES_PASSWORD` | database password; rejected while it contains `change-me` |
| `SECRET_KEY` | signs session tokens; at least 32 characters, rejected while it contains `change-me`. Changing it logs everyone out |

**Backend**

| Setting | Default | |
|---------|---------|---|
| `POSTGRES_HOST` | `localhost` | database host when the backend runs outside Docker (always `db` inside) |
| `POSTGRES_PORT` | 5432 | database port outside Docker; the dev override also publishes the database there |
| `UPLOAD_DIR` | `data/photos` | photo storage. In Docker, the host directory mounted at `/data/photos` (default `./data/photos`), owned by `PUID:PGID` automatically |
| `SESSION_DAYS` | 30 | a session ends after this many days without a visit (browser sessions renew daily while in use) |
| `SESSION_MAX_DAYS` | 90 | hard cap: a session never outlives this, counted from the login |
| `SECURE_COOKIES` | `false` | send the session cookie only over HTTPS; set `true` when serving through an HTTPS proxy |
| `ALLOW_REGISTRATION` | `false` | enable `POST /auth/register` |
| `MAX_UPLOAD_MB` | 40 | limit for JPEG, PNG, TIFF, HEIC, WebP |
| `MAX_RAW_UPLOAD_MB` | 70 | limit for RAW files |
| `BACKGROUND_DERIVATIVES_MB` | 20 | above this size, previews and thumbnails are generated after the upload response |
| `EXIFTOOL_PATH` | `exiftool` | ExifTool binary, looked up on `PATH` |
| `TRASH_DAYS` | 30 | trash retention |
| `EBIRD_API_KEY` | empty | this installation's own eBird key, for *Seen lately* in the [Near me](#near-me) tab; empty: not shown, and eBird is never called |

**Docker Compose and the frontend container**

| Setting | Default | |
|---------|---------|---|
| `BIND_ADDRESS` | `0.0.0.0` | interface the web UI is published on: every interface, so other devices on the network can reach it; `127.0.0.1` for this machine only |
| `HTTP_PORT` | 3000 | port the web UI is published on |
| `PUID`, `PGID` | 1000 | user and group the backend runs as and the photo files belong to; not 0 |
| `API_PORT` | 8000 | port the API is published on, on `127.0.0.1`, by the development override only |
| `TRUSTED_PROXIES` | empty | addresses or CIDRs of a reverse proxy in front of the frontend (space or comma separated), whose `X-Forwarded-For` is then trusted |
| `BASE_PATH` | empty | path the app is served under, such as `/birdography`, so that other apps can share the address; empty: at the top. Works whether or not the proxy in front takes the path off. Without a proxy the app is then at `http://<address>:3000/birdography`, and older links lead there |
| `CLIENT_MAX_BODY_SIZE` | `115m` | nginx limit for an upload (any other request may have 1 MB); keep it above `MAX_RAW_UPLOAD_MB` + `MAX_UPLOAD_MB`, since a RAW+JPEG pair is one request. A pair over it gets nginx's own 413, which the Upload tab shows as "Too large for the server's request limit" with *Separate* to send the two files one by one |
| `API_URL` | `http://localhost:8000` | where `npm run dev` proxies `/api` (Vite only) |
| `ENV_FILE` | `.env` | file the `db` and `backend` containers read their settings from; `scripts/dev.sh` points it at `.dev/config.env` |

`GET /health` reports the upload limits and the ExifTool version in use (`null` if it is missing).

## Backups

All state is in two places: the database (`db-data` volume) and the photo files (`UPLOAD_DIR`). Both scripts run on the Docker host, from anywhere, against the running stack:

```bash
scripts/backup.sh [--db-only] [--keep N] [DEST]   # DEST defaults to ./backups
scripts/restore.sh [--force] DEST/birdography-YYYYmmdd-HHMMSS
```

A backup is a directory with `db.dump` (`pg_dump`, run inside the db container so versions always match), `photos.tar` and `manifest.json` (date, schema revision, counts, SHA-256 of both files). It is readable by its owner only, since the dump holds password hashes. The photos are archived after the dump, so every file the dump refers to is in the archive. Avoid running `purge-trash` during a backup, since it deletes files.

`--db-only` skips the photos. Photo files are written once under random names and never changed, so incremental tools (restic, borg, rsync, NAS snapshots) back them up well; above a few tens of GB, prefer `--db-only` plus one of those on `UPLOAD_DIR`. `--keep N` then deletes all but the newest N backups in `DEST`. Schedule it with cron or a systemd timer, for example nightly:

```cron
30 3 * * * cd /srv/birdography && scripts/backup.sh --keep 14 /mnt/backups/birdography
```

`restore.sh`:

1. Checks the manifest checksums and refuses a backup from a newer version (a schema revision these migrations don't know).
2. Refuses to replace an install that has accounts, unless `--force` is given.
3. Restores into a side database and only swaps it in once `pg_restore` succeeded, so a failed restore changes nothing.
4. Moves the current photo files to `.pre-restore-<date>/` inside the photo directory (never deletes them) and unpacks the archive.
5. Restarts the backend, which migrates an older backup to the current schema, and runs `verify-files`.

On a new machine, start the stack first (`docker compose up -d`), then restore. Delete `.pre-restore-*` once you have checked the result.

Both scripts call `docker compose`; set `COMPOSE` for anything else, for example `COMPOSE="docker compose -p birdography" scripts/backup.sh`.

### Upgrading PostgreSQL

A PostgreSQL major version (the `18` in `postgis/postgis:18-3.7`) cannot read the previous one's data files.
After a major bump the `db` container stops with a message about `pg_upgrade`, and the old data stays untouched in
the `db-data` volume. Move it over with a backup on the old version and a restore on the new one:

```bash
git fetch                                            # but don't switch yet: the stack must still be on the old version
scripts/backup.sh /safe/place                        # with the stack running
docker compose down
docker volume rm <project>_db-data                   # the backup is the copy; <project> is the folder name, see `docker volume ls`
git pull                                             # the new version
docker compose up -d --build --wait                  # empty database, migrations run
scripts/restore.sh /safe/place/birdography-<date>    # no --force needed: the new install has no accounts yet
```

To keep the old data for a rollback, copy the volume first:
`docker run --rm -v <project>_db-data:/from:ro -v birdography-pg-old:/to alpine cp -a /from/. /to/`. Delete it once
the restored install has been checked. The dev stack's data is disposable: `scripts/dev.sh reset` starts it over.

`python -m app.cli verify-files [--checksums]` compares the catalog with the photo directory: files missing or with the wrong size (or hash, with `--checksums`, which reads everything) fail it, and files no row refers to are listed. Run it after restoring photos from your own file backup.

## Map

`GET /photos/points` returns every located photo of the user as `{id, lat, lon}`, newest first, with the same filters as `GET /photos` (see [Catalogue filters](#catalogue-filters)) and no limit: about 40 bytes a photo, gzipped by nginx. The frontend clusters them in the browser with [supercluster](https://github.com/mapbox/supercluster) (`src/clusters.ts`):

- Every marker is `MARKER_PX` (40 px) wide: a round thumbnail for one photo, a count for a group.
- Markers whose centres are closer than `JOIN_PX` (1.5 markers) join into one. supercluster places groups at the average position of their photos, which can drift onto a neighbour, so a last pass joins anything still overlapping into the larger marker. No two drawn markers overlap at any zoom; a test checks this over random photo clouds at every zoom level.
- Clicking a group (or Enter/Space on a focused one) opens a panel with all its photos, newest first, 60 at a time; a photo opens its details. "Zoom in" flies to the level where the group splits. Photos at the same spot never split, so their panel has no zoom button.

## Catalogue filters

`GET /photos`, `/photos/points`, `/photos/summary`, `/photos/species`, `/photos/locations` and `/photos/regions` take the same filters, combined with AND:

| Parameter | Matches |
|---|---|
| `species_id` (repeatable) | photos with any of these species |
| `camera_make`, `camera_model` | the brand and the model, as listed by `GET /photos/cameras` |
| `has_camera` | `true` with a known camera, `false` without |
| `date_from`, `date_to` | the day on the camera's clock (`taken_at_local`), both days included |
| `dated` | `true` with a date, `false` without |
| `located` | `true` with a position, `false` without |
| `location_id` | a place, as listed by `GET /photos/locations` |
| `region` | a region (`PT-11`), a country with all its regions (`PT`), or a continent (`Europe`), as listed by `GET /photos/regions` |

`GET /photos/summary` answers `{photos, species}` for the filters. `GET /photos/species` lists the species of the
matching photos in taxonomic order, with how many photos each has, its [picture](#favourite-photos) and the first and last day; a photo
of two species counts for both. `GET /photos/locations` does the same for places, the latest visited first, each with its newest photo. `GET /photos/regions` lists where they were taken, with counts. `GET /photos/cameras` lists the user's cameras
as `{make, model, photos}`, most used first. Brand and model come from EXIF `Make` and `Model`, with the
brand written as people know it (`NIKON CORPORATION` → Nikon) and dropped from the model (`NIKON Z 8` → Z 8); the
list is `BRANDS` in `app/exif.py`. A camera the user names (`PATCH /photos/{id}` with `camera_make` and `camera_model`,
always both) is written the same way and marked `camera_manual`; two nulls go back to what the file says.

## Favourite photos

A species' picture is its newest photo, or the one the user chose: `PUT /photos/{id}/favourite/{species_id}` makes the
photo the favourite, in place of any other (400 if it doesn't show that species), and `DELETE` on the same address goes
back to the newest. Both answer with the photo, whose `favourite_of` has the ids of the species it is the favourite of.

`photos.taken_by_species` picks the picture for the species list, the checklists and Near me. A favourite counts only
among the photos asked for: the checklist of Spain never shows one taken in Portugal. The rows of `species_favourites`
stay while the photo is in the trash or its species is taken off, so undoing that brings the favourite back. Decisions:
[plan 0021](docs/plans/0021-favourite-photo-of-a-species.md).

## Regions

Every photo with a position has a `region_code`: the eBird code of its region (`PT-11`), or of its country where eBird has no regions (`GI`). `exif.set_point` sets it together with the position, with the SQL from `app/regions.py`: the shape that holds the position, else the nearest within 50 km, else none.

The countries, regions and shapes are in the `regions` table, filled by migration 0002 from `backend/app/regions.csv.gz`. That file is built from Natural Earth's map by a script, which also holds the tables that turn Natural Earth's areas into eBird's regions:

```bash
cd backend
uv run --script scripts/build_regions.py    # downloads about 41 MB; the same input gives the same file
```

After changing the data, add a migration that updates `regions` and the photos' `region_code`. Sources, accuracy and decisions: [plan 0011](docs/plans/0011-regions-for-every-photo.md).

## Towns

`GET /near/towns?q=` finds towns and villages by name for the map's search, next to the regions of `GET /near/regions`:
the start of any word of the name counts, ignoring case, accents and hyphens, and towns of 100,000 people or more are found by
their other names too ("Lisboa" for Lisbon). They are in the `towns` table, filled by migration 0011 from
`backend/app/towns.csv.gz`: [GeoNames](https://www.geonames.org/)' places of some 500 people or more, built with

```bash
cd backend
uv run --script scripts/build_towns.py    # from the geonamescache package, whose version fixes the data
```

After changing the data, add a migration that fills `towns` again.

## Places

A photo with a position belongs to a place, a row of `locations`: the user's nearest one within 1 km, or a new one without a name. `app/places.py` decides when the position is written, and a place never moves afterwards. `PATCH /photos/{id}` with a `location_id` (or null) puts a photo elsewhere for good (`location_manual`). `POST /photos` and `PATCH /photos/{id}` take a `place_name` with `lat` and `lon`, for the place at that spot if it has no name yet. Places are renamed with `PATCH /locations/{id}` and joined with `POST /locations/{id}/merge-into/{target}`. Photos from before there were places get theirs with:

```bash
python -m app.cli group-photos
```

Decisions: [plan 0013](docs/plans/0013-places-and-grouping.md) and, for the names, [plan 0022](docs/plans/0022-naming-and-managing-places.md).

## Uploads

`POST /photos` takes one file per request. The type is detected from the content, never the file name: unsupported content gets 415, files over the limit 413, a file already uploaded by anyone 409 (with `photo_id` when it is the user's own photo and not in the trash). An optional `species_ids` form field (repeatable) sets the photo's species in the same request; an unknown one gets 400 and nothing is stored. Optional `lat` and `lon` (both or neither, else 422) are a spot the user chose on the map, stored instead of the camera's GPS as in `PATCH /photos/{id}`, with an optional `place_name`. Without `species_ids`, species come from the file's [keywords](#keywords). For a RAW+JPEG pair, the camera JPEG goes in the optional `companion` field: it becomes the photo's `preview` with its metadata removed (orientation kept). The main file must then be RAW (else 400) and the companion a JPEG (else 415) under the non-RAW limit (else 413). The Upload tab pairs files by name (`DSC_0001.NEF` + `DSC_0001.JPG`, any case) and, before sending, compares the two files' `DateTimeOriginal` (with its sub-second part), `Make` and `Model`, read in the browser by `src/lib/exif.ts` (JPEG, TIFF-based RAWs, CR3, RAF). A pair that looks like two shots waits, with a notice, until the user uploads it as a pair anyway or separates it; when the files can't be compared it says so and goes ahead. The server runs the same comparison (`exif.pair_warning`) and only logs a mismatch, storing the pair as sent. ExifTool tells the TIFF-based RAW formats (NEF, ARW, DNG, PEF…) apart from plain TIFF; it trusts the extension for those, so detection runs on an extension-less temp file under `UPLOAD_DIR/.tmp`.

Each photo stores up to three files: the `original`, a JPEG `preview` for formats browsers cannot show (RAW, HEIC, TIFF) and a `thumbnail`. The thumbnail is a WebP of what the tiles show, the middle of the photo: a square of a tall one, 4:3 of a wide one, 640 px on the short side so that it stays sharp. A new tile shape needs `THUMBNAIL_MAX_RATIO` changed and the thumbnails made again. Derived files keep only the orientation, no GPS or other metadata. If a preview or thumbnail cannot be made the upload still succeeds and the file endpoint falls back to the original. Make the missing ones with the command below. It also makes JPEG thumbnails again, as all were until January 2027: run it once after updating from such a version.

```bash
python -m app.cli backfill-derivatives [--photo ID]
```

Browsers keep previews and thumbnails for a year (`Cache-Control: immutable`), since a stored file never changes. When thumbnails are made differently, raise `THUMBNAIL_VERSION` in `frontend/src/api.ts` along with the change in `derivatives.py`: it is part of their address, and a new address is the only thing that makes every browser fetch them again. Don't count on `Vary: Cookie` for that: it should make a browser ask again after a login or logout, but Chrome (seen in version 159) keeps its copy, even through a hard reload. A browser that does ask again gets a short 304 instead of the picture, thanks to the `ETag` (the file's SHA-256). An original standing in for a preview or thumbnail that isn't there yet, and an old JPEG thumbnail, are checked every time, so the real one shows up once it is made.

Design and decisions: [plan 0002](docs/plans/0002-phase1-photo-upload-api.md).

## Accounts

Registration is disabled by default. Create a user from the CLI:

```bash
docker compose exec backend python -m app.cli create-user you@example.com
# or, outside Docker
cd backend && uv run python -m app.cli create-user you@example.com
```

Set `ALLOW_REGISTRATION=true` to enable `POST /auth/register`. New passwords need at least 10 characters (existing ones keep working).

Sessions are signed tokens, sent as an HTTP-only cookie or, from `POST /auth/login`'s `access_token`, as a bearer token. Browser sessions slide: the cookie is re-issued with a fresh `SESSION_DAYS` expiry about once a day while it is used, up to `SESSION_MAX_DAYS` after the login, so an active user stays logged in and an idle or stolen cookie still dies. Bearer tokens keep their original expiry. `POST /auth/login` and `GET /auth/me` return `expires_at`; the frontend uses it to return to the login page when the session ends. `POST /auth/password` (`current_password`, `new_password`) changes the password and ends every other session of the account; the calling browser gets a new cookie, bearer clients log in again. There is no email flow, so a forgotten password is reset from the CLI, which also ends all sessions:

```bash
python -m app.cli set-password you@example.com
```

Failed logins are throttled: after 5 failures for one email, or 20 from one client address, within 15 minutes, `POST /auth/login` answers 429 with `Retry-After` without checking the password. Wrong current passwords in `POST /auth/password` count too. The counters live in the backend's memory, so a restart clears them; they assume the single uvicorn worker the image runs.

The client address is the one nginx forwards. Behind another reverse proxy, set `TRUSTED_PROXIES` to its address, otherwise every request counts as coming from the proxy and 20 failures block logins for everyone.

## Species list

The built-in species list ships with the app in `backend/app/species.csv.gz`: every species with its scientific, English
and Portuguese (Portugal) names, its American name where that differs ("Gray Heron": matched and searched, not shown), family, order, taxonomic order and Cornell's species code (eBird's). Load it once
after installing, and again after an update that changes it:

```bash
docker compose exec backend python -m app.cli import-species
```

It comes from open data ([plan 0016](docs/plans/0016-open-bird-data.md)): species, order, codes, English and American (Clements) names from
[AviList](https://www.avilist.org), Portuguese names from the
[IOC World Bird List](https://www.worldbirdnames.org)'s multilingual edition. Their licences ask for credit, which the
README and the command give. `backend/scripts/build_species.py` builds the file from the two spreadsheets, downloaded by
hand, and prints the species left without a Portuguese name.

`backend/app/names_pt.csv` fills in Portuguese names the open list lacks, one line each: the scientific name, the name and
the page it is from. Look a name up in Portuguese sources, never make one up, and leave out what you can't find.

Species already in the catalogue are matched by code, else by scientific name, and keep their ids, so photos keep their
species. What you typed stays (`species.names_manual`), and only a missing name is filled in. Running it again changes
nothing.

Older versions loaded eBird's list from its API (`import-taxonomy`, now gone). `import-species` replaces what came from
there: names, codes and order become the list's, and are cleared where it has none. AviList gives no code to 28 species
it draws differently from eBird, such as the Carrion Crow. Species only eBird has, such as the Hooded Crow, are kept with
their names and photos, without a code or a place in the order, and named in the output; they can be merged into one of
the list.

A species added by hand that turns out to be one of the list can be merged into it: from the photo details (the
merge button next to a hand-added species), `POST /species/{id}/merge-into/{target}`, or

```bash
python -m app.cli merge-species SOURCE_ID TARGET_ID
```

Its photos, in every account, move to the target (a photo that has both keeps the target once), and it goes to the
trash. An account's favourite photo of it becomes the target's, unless there is one already. Species of the list can't be merged away. `DELETE /species/{id}` follows the same rule, and also refuses a species another account's photos show.

`GET /species?q=` searches the three names, ignoring case, accents and hyphens ("garca real" finds Garça-real), and
ranks species you have photographed first, then names starting with the text, then taxonomic order;
`photographed=true` keeps only yours (the Catalogue's filter). Each account chooses which name comes first in the
UI (English, Portuguese or scientific) on the profile page, saved with `PATCH /auth/me`.

## Usual species

`app/sources/gbif.py` answers which species are usually found around a place in a month, and how often each was reported
there in the last ten years ([plan 0016](docs/plans/0016-open-bird-data.md)). `GET /near/likely?lat=&lon=&radius=&month=`
gives them with the user's photos of each, and how likely each is compared with the most reported one there; `likely` is
null for all of them when that one has fewer than 20 reports, which is too few to compare. It asks [GBIF](https://www.gbif.org)'s
public API for the counts in eBird's yearly open dataset; no key is needed.

`app/usual.py` keeps each answer in the `area_species` table, by place (rounded to about a kilometre), radius and month,
without saying who asked. After 90 days it asks again, and uses the old answer when GBIF can't be reached.

Species are matched by scientific name. `app/sources/ebird_names.csv` has the ones eBird names differently from the species list;
after changing the list, a test says which of its rows no longer fit, and a migration should empty `area_species`, whose
answers have the old names. The tests never call GBIF: they replace `urlopen`.

## Checklists

`GET /checklists/{code}` lists the species reported in a continent ("Europe"), a country ("PT") or a region of one ("PT-11") in the last ten years,
from the same data and kept the same way, with the user's photos taken there (`app/checklists.py`). `rare` marks those reported less than 1 in
10,000 records and less than 500 times (100 on a continent), and those the user photographed there but nobody reported:
they aren't counted as missing. The Species tab shows it for the region picked there (`?region=PT-11&show=missing`), and
`GET /checklists?q=` finds the countries and regions to pick from.

A continent is asked as the list of its countries in `regions`, so its reports and the user's photos follow the same
borders. GBIF's own continents differ: they put the Canary Islands in Africa, and the photos taken there are in Spain, so
in Europe.

The reports have eBird's name of the region instead of its code. `app/sources/ebird_regions.csv` has the names that differ
from those in `regions`, several for a region that eBird divides further. A script builds it, with the corrections made by
hand; run it after changing the regions, against a running database:

```bash
cd backend
uv run python -m scripts.build_region_names    # asks GBIF about 1,500 times, in some 15 minutes
```

About 240 of the 3,441 regions have no reports under any name, mostly where eBird's division is older or newer than the
map's (half of Slovenia's municipalities, Vietnam's provinces before 2025). Their checklist has only the user's own photos.

## Near me

The tab shows the [usual species](#usual-species) within 1 to 50 km, 2 at first. The distances of the slider are `RADII` in
`frontend/src/lib/near.ts`; the map follows it, and the address and the question wait until it rests (`useSettled`), since
GBIF refuses several questions at once ([plan 0024](docs/plans/0024-near-me-distance-slider.md)). With an eBird key it also has *Seen lately*: the species reported in
the last days, and where.

**The key is optional, and yours.** Get a free one at https://ebird.org/api/keygen, put it in `.env` as `EBIRD_API_KEY` and
run `docker compose up -d` (a plain `restart` doesn't read `.env` again). In the dev stack it goes in `.dev/config.env`.
eBird's terms then apply to your install: non-commercial use only, unless eBird agrees otherwise. Without a key the app
never calls eBird's API, and nothing else depends on it.

`GET /near/sources` says whether there are live sightings, and `GET /near?lat=&lon=&radius=&days=` lists them with the
user's photos of each species (`app/near.py`, `app/sources/ebird.py`; [plan 0015](docs/plans/0015-near-me.md)). It answers
503 without a key, and 502 with a reason when eBird can't be reached or refuses the key. Species are matched as the usual
ones are, by scientific name.

`GET /near/nearest?species_id=` with the same place and days gives the sighting of one species closest to it, or null, for
*Feeling lucky?*. It asks eBird for every spot of that species, so the page calls it only when *Nearest* is picked.

Answers are cached in the backend's memory for 30 minutes, and never stored. The tests never call eBird: they replace `urlopen`.

"Use my position" only works over HTTPS or on `localhost`; browsers refuse it on other addresses. For a phone, see
[HTTPS with Tailscale](#https-with-tailscale).

## HTTPS with Tailscale

[Tailscale](https://tailscale.com/) gives the server an HTTPS address that only your own devices can open, without a
domain or an open port. "Use my position" then works on a phone.

1. Install Tailscale on the server and on the phone, signed in to the same account.
2. In the admin console's DNS page, turn on MagicDNS and HTTPS Certificates. The server's name then appears in the
   public list of certificates, so rename it first if it says too much.
3. In `.env`, set `SECURE_COOKIES=true` and `BIND_ADDRESS=127.0.0.1`, so the app is reached only through Tailscale (or on
   the server itself), and run `docker compose -f docker-compose.yml up -d`.
4. On the server, run `tailscale serve --bg 3000` (your `HTTP_PORT`). It prints the address,
   `https://<server>.<tailnet>.ts.net`, and keeps serving after a restart. `tailscale serve reset` stops it.
5. Open that address on the phone and log in.

To keep the rest of the address free for other apps, set `BASE_PATH=/birdography` in step 3 and run
`tailscale serve --bg --set-path /birdography 3000` in step 4. The app is then at
`https://<server>.<tailnet>.ts.net/birdography`. Browsers treat apps that share an address as one site, so only put apps
you trust beside it. The certificate is for the full name only: `https://<server>` doesn't work.

All requests now reach the app from one address, so failed logins on one device can block the others for a while. To
count each device on its own, find that address at the start of the lines of `docker compose logs frontend` (usually the
Docker network's gateway, such as `172.18.0.1`), set `TRUSTED_PROXIES` to it and run step 3's command again.

Use `tailscale serve`, not `tailscale funnel`: Funnel puts the app on the public internet. More in
[Tailscale's docs](https://tailscale.com/docs/features/tailscale-serve).

## Trash

Deleting a photo, location, species or account through the API moves it to the trash instead of removing it. Trashed rows are hidden and recoverable for `TRASH_DAYS` (default 30). Photos linked to a trashed location or species show up as unlinked until it is restored or purged.

```bash
python -m app.cli restore-user you@example.com   # account, with its photos and locations
python -m app.cli restore photo 42                # or: location, species
python -m app.cli purge-trash [--days N]          # permanently delete expired rows, their files and stale upload temp files
```

Run `purge-trash` periodically (cron on the host, for example). Nothing schedules it for you yet.

## Metadata

Date, camera settings and GPS are read from every upload with ExifTool and the full tag set is kept in `photos.exif`. Uploads are never refused because ExifTool can't read them: the photo is stored without metadata and the backend logs a warning. To read them again, for photos uploaded while ExifTool was missing, timed out or failed on the file, or after an ExifTool upgrade:

```bash
python -m app.cli reread-metadata [--photo ID]
```

It rewrites the metadata columns from the stored originals, and the width and height of RAW originals, keeps dates, cameras and positions the user set by hand and skips photos whose original is missing.

The backend keeps one ExifTool process running and sends it one call at a time (`app/exiftool.py`), because starting it takes longer than most answers. A call that takes over 20 seconds, or a crash, ends that process, and the next call starts another.

RAW width and height are the visible image, as the camera's own JPEG would be, not the sensor size with its margins: they come from `DefaultCropSize` (DNG, newer ARW), Nikon's `CropArea`, the EXIF image size, and only then ExifTool's `ImageSize`. Other formats get their dimensions from Pillow.

### Keywords

Keywords an editor saved into the file (`XMP-dc:Subject`, `XMP-lr:HierarchicalSubject`, `IPTC:Keywords`) are read from `photos.exif` by `app/keywords.py`. A photo uploaded without `species_ids` gets the species they name: `species.from_keywords` compares whole keywords with the scientific, English, American and Portuguese names, ignoring case, accents and hyphens. The API lists the rest as the photo's `keywords`. For photos uploaded before, or before `import-species`, give those without a species theirs with:

```bash
python -m app.cli tag-from-keywords
```

Limits and decisions: [plan 0014](docs/plans/0014-species-from-keywords.md).

### Time zone of the taken date

`taken_offset_minutes` is the camera's `OffsetTimeOriginal` when it records one (bodies from about 2019 on). Otherwise it is the offset of the time zone at the photo's position on that date, looked up with tzfpy and `zoneinfo`; without a position it stays null and `taken_at` reads the local time as UTC. The position is the camera's GPS, or a spot the user chose on the map (`POST /photos` or `PATCH /photos/{id}` with `lat` and `lon`, both or neither; nulls go back to the camera's GPS; `point_manual` in the response tells which). A date set by the user (`PATCH /photos/{id}` with `taken_at_local`) gets its offset the same way, and follows a later position, unless it was sent with an offset of its own; `taken_at_local: null` goes back to what the file says. With `taken_time_known: false` only the day counts: it is stored at 12:00, which no time zone moves to another day, and the UI leaves the time out. Decisions: [plan 0023](docs/plans/0023-date-and-camera-by-hand.md).

## Migrations

Migrations run automatically when the backend container starts. To create one after changing `app/models.py`:

```bash
cd backend
uv run alembic revision --autogenerate -m "describe the change"
uv run alembic upgrade head
```

Review the generated file before committing. Spatial (GiST) indexes are declared explicitly in `__table_args__` with `spatial_index=False` on the column, so autogenerate should not propose any; if it does, the model is missing the index.

Constraint and index names follow the convention set on `Base.metadata` (`pk_`, `fk_<table>_<column>_<referred>`, `uq_<table>_<column>`, `ck_<table>_<name>`, `ix_<table>_<column>`). Migrations name every constraint explicitly so `alembic check` can match them.

```bash
uv run alembic check                     # models and migrations in sync (also runs in CI)
uv run alembic upgrade head --sql        # print the SQL instead of running it
```

## Tests

Backend tests and `alembic check` read the database credentials from `.env` (see Setup), so create it first. Tests run against a real PostGIS database named `birdography_test`, created on first run:

```bash
docker compose up -d db
cd backend
uv run pytest
uv run pytest --cov      # with coverage; CI requires 100% (lines and branches)
```

Tests marked `exiftool` are skipped when ExifTool is not installed, so coverage falls short locally without it. CI installs it and runs everything.

RAW handling is tested against real camera files (NEF, CR3, ARW, DNG) in `backend/tests/fixtures/raw/`, shrunk to under 2.1 MB each by dropping their sensor data. [Its README](backend/tests/fixtures/raw/README.md) lists the sources and explains how to regenerate the files or add a camera.

Frontend unit tests use [Vitest](https://vitest.dev/) with jsdom and Testing Library, next to the code they test (`*.test.ts(x)`):

```bash
cd frontend
npm test                 # once, with coverage; CI requires 100% (lines, branches, functions, statements)
npm run test:watch       # rerun on changes
```

`src/main.tsx` is the only file excluded from coverage, since it just mounts the router; the routes themselves are tested in `src/routes.test.tsx`. Helpers live in `src/test/`:

- `mockApi(routes)` replaces `fetch` with canned replies keyed by `"METHOD /path"` and returns the calls made. A request to an unknown route fails the test.
- `deferred()` gives a reply that arrives when the test says so, to check loading states.
- `makePhoto()` builds a `Photo` with sensible defaults.
- `stubXhr()` (`src/test/xhr.ts`) replaces `XMLHttpRequest`, which the Upload tab uses for progress: each request lands in the returned list, and the test sends progress, answers or fails it.
- `src/test/leaflet.tsx` stands in for `react-leaflet` (`vi.mock("react-leaflet", () => import("@/test/leaflet"))`), because Leaflet needs layout, SVG and canvas APIs that jsdom lacks. Markers render as elements carrying their position, `clickMap(lat, lon)` triggers a map click, and `dragPin(lat, lon)` drops the draggable marker somewhere else.

## Code style

```bash
cd backend && uv run ruff check --fix . && uv run ruff format .
cd frontend && npm run lint && npm run format
```

The frontend is linted with [oxlint](https://oxc.rs/docs/guide/usage/linter) (`.oxlintrc.json`) rather than ESLint: its type-aware rules run on `oxlint-tsgolint`, which is built on the TypeScript 7 compiler, while typescript-eslint does not support TypeScript 7. `npm run lint` fails on warnings too. Besides correctness rules it checks promises (`no-floating-promises`, `no-misused-promises`: use `void` for fire-and-forget calls and wrap async handlers as `onClick={() => void save()}`), hooks dependencies, and accessibility (clickable elements must be buttons or links).

CI runs lint, format checks, backend and frontend tests with their coverage gates, `alembic check` and the frontend build on every push and pull request. A `deploy` job also runs shellcheck on the scripts, starts the production stack, checks that only the UI is published and that the backend runs unprivileged, then backs up, deletes everything, restores and compares the restored photo with the original; it also restores a backup from the PostGIS 17 image and starts the dev stack.

## Dependabot

Dependabot opens weekly update PRs (`.github/dependabot.yml`): one grouped PR per ecosystem for minor and patch bumps, majors on their own, each held until the release is 2 days old. Security fixes are not delayed (they come from the repository's Dependabot security updates setting). Majors of `node` and `postgis/postgis` are ignored on purpose: a Node major moves the Dockerfile, CI and this file together, to an LTS line only; a PostgreSQL major needs the data migration in [Upgrading PostgreSQL](#upgrading-postgresql). Dependabot does not track the PostGIS image of CI's `services` block or the Node version in CI, so those follow the compose file and the Dockerfile by hand.

Minor and patch PRs merge on their own: `.github/workflows/dependabot-auto-merge.yml` approves a Dependabot PR whose update type is minor or patch and whose compatibility score is at least `DEPENDABOT_AUTO_MERGE_MIN_SCORE` (a repository variable, 90 if unset; the score is Dependabot's share of other repositories where the same update kept CI green, and a dependency without data counts as 0), then turns on GitHub's auto-merge. GitHub squash-merges when the `main` ruleset is satisfied: required checks green on the current head, branch up to date, review present. The workflow needs three repository settings: "Allow auto-merge" (General), "Allow GitHub Actions to create and approve pull requests" (Actions → General), and a `main` ruleset whose review rule the bot's approval satisfies (not "Require review from Code Owners") and whose required checks include `deploy`. Every Dependabot PR gets a line in the workflow's summary saying whether it was queued or left for review; majors and low or unknown scores are left.
