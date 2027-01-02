<p align="center">
  <img src="frontend/public/logo.svg" alt="" width="112" height="112">
</p>

<h1 align="center">Birdography</h1>

<p align="center">
  A self-hosted catalogue for your bird photography: your photos, the species in them, and the places you took them.
</p>

<p align="center">
  <a href="https://github.com/MatiasN/Birdography/actions/workflows/ci.yml"><img src="https://github.com/MatiasN/Birdography/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/MatiasN/Birdography" alt="MIT license"></a>
</p>

Birdography runs on your own machine or server with Docker. It reads the date, camera settings and GPS position
from your files (JPEG, HEIC and the RAW formats of the main camera brands), keeps the species you tag in English,
Portuguese and Latin, and puts every photo on a map. It is meant to sit next to tools like eBird and Merlin, not to
replace them: you own the photos, and it shows what you still need to photograph and what is likely around you.

## A tour

**Catalogue.** Every photo, newest first, with its species, date and camera. Filter by species (search in any of
the three languages), by the day it was taken (or no date), by camera brand or model (or unknown), and by whether it has a position. The
filters live in the address bar, so Back undoes a change and a link keeps them. Open a photo and its details sit
beside the grid on a wide screen, or fill the screen on a phone: species, when it was taken (with its time zone),
camera, lens and settings, the file, and where it was. To place a photo the camera couldn't, the map there opens over the
whole screen: tap the spot, search for a town or a region, or take one of the places you have already been to. Somewhere new can
get its name right there. A scan or a photo that lost its data can be given a date, with or
without the time, and a camera, picked from those you have or typed.

<p align="center">
  <img src="docs/screenshots/catalogue.webp" alt="The Catalogue with a photo's details open beside the grid, light theme" width="49%">
  <img src="docs/screenshots/catalogue-dark.webp" alt="The Catalogue with a photo's details open beside the grid, dark theme" width="49%">
</p>

**Places.** Photos taken within a kilometre of each other form a place, which you name: "Salreu", with every species you
have photographed there. The Catalogue groups by place, under country and region, or by species, and finds a place by
name. Regions are worked out on your own server, from the photo's position. Each place has a page with its map, when you
were there, its species and its photos. *My places*, on the profile page, lists them all, those without a name first, to
name and rename one after the other.

<p align="center">
  <img src="docs/screenshots/places.webp" alt="The Catalogue grouped by place, under country and region, light theme" width="49%">
  <img src="docs/screenshots/places-dark.webp" alt="The Catalogue grouped by place, under country and region, dark theme" width="49%">
</p>

<p align="center">
  <img src="docs/screenshots/place-page.webp" alt="The page of a place: its name, region, visits, map, species and photos, light theme" width="49%">
  <img src="docs/screenshots/place-page-dark.webp" alt="The page of a place: its name, region, visits, map, species and photos, dark theme" width="49%">
</p>

<p align="center">
  <img src="docs/screenshots/my-places.webp" alt="My places: every place with its newest photo, region, number of photos and last visit, one of them being named, light theme" width="49%">
  <img src="docs/screenshots/my-places-dark.webp" alt="My places: every place with its newest photo, region, number of photos and last visit, one of them being named, dark theme" width="49%">
</p>

**Upload.** Drop photos on the page or pick them from your phone. Nothing is sent until you confirm it, one photo at a
time or several ticked together, so there is time to pick the species, for the whole batch or for one photo, and to add
one that isn't in the list yet on the spot. The place too: choose it on the map for the whole batch, for the ticked
photos or for one, and name it if it is new. Confirmed files show their progress; two go at a time. A RAW and its camera
JPEG with the same name go up as one photo, the JPEG becoming the preview; before that, Birdography reads both files in
the browser and, when their date or camera don't match, asks whether they really are the same shot. Files already in
your catalogue are recognised and not stored twice. A photo you tagged in Lightroom comes with its species: keywords that name one, in British or American
English, Portuguese or Latin, are matched to the list.

<p align="center">
  <img src="docs/screenshots/upload.webp" alt="The Upload tab: a RAW+JPEG pair waiting for a decision, a JPEG already uploaded, light theme" width="49%">
  <img src="docs/screenshots/upload-dark.webp" alt="The Upload tab: a RAW+JPEG pair waiting for a decision, a JPEG already uploaded, dark theme" width="49%">
</p>

**Map.** Every located photo at once. Photos close together join into one marker with a count; click it to see
them, or zoom in to split it. A photo opened from the map keeps the map beside it.

<p align="center">
  <img src="docs/screenshots/map.webp" alt="The Map with a group of photos open beside it, light theme" width="49%">
  <img src="docs/screenshots/map-dark.webp" alt="The Map with a group of photos open beside it, dark theme" width="49%">
</p>

**Every species, in your language.** The list has over 11,000 species with their English, Portuguese and
scientific names, from open data, loaded with one command and no internet. The search finds a species by any of the three,
puts the ones you have photographed first, and the profile page sets which name comes first everywhere. A species
you added by hand and later recognise can be merged into the real one, photos and all.

**A page per species.** The Species tab shows every species you have photographed, in field-guide order or by date or
number of photos. Each has a page with its three names, when and where you photographed it, and the photos. Its picture is
your newest photo of it, until you star a better one, there or in the photo's details. Pick a
continent, a country or a region to see its checklist instead: the species reported there, which of them you have
photographed there and which are missing, with rarities apart.

<p align="center">
  <img src="docs/screenshots/species.webp" alt="The Species tab with every species photographed, light theme" width="49%">
  <img src="docs/screenshots/species-dark.webp" alt="The Species tab with every species photographed, dark theme" width="49%">
</p>

<p align="center">
  <img src="docs/screenshots/species-page.webp" alt="The page of the European Robin: its names, family, dates, regions and photos, light theme" width="49%">
  <img src="docs/screenshots/species-page-dark.webp" alt="The page of the European Robin: its names, family, dates, regions and photos, dark theme" width="49%">
</p>

**Near me.** The species usually found within 1 to 50 km of you at this time of year, or anywhere you search and in any
month, the likeliest first, each marked as photographed or not yet; *Missing* leaves only those still to photograph, and
*Feeling lucky?* picks the likeliest of them. It needs no key or account. If you add your own free
[eBird](https://ebird.org) key, *Seen lately* also shows what was reported in the last days, and where; eBird's terms then
apply to you, non-commercial use only. See [Near me](CONTRIBUTING.md#near-me).

<p align="center">
  <img src="docs/screenshots/near-me.webp" alt="The Near me tab: the species usually found around Faro in April, each photographed or not yet, beside a map, light theme" width="49%">
  <img src="docs/screenshots/near-me-dark.webp" alt="The Near me tab: the species usually found around Faro in April, each photographed or not yet, beside a map, dark theme" width="49%">
</p>

**On any screen, in your theme.** A sidebar on desktop, a bottom tab bar on phones, with large touch targets.
Light, dark, or whatever your system uses, chosen on the profile page.

## On mobile

The same app on a phone: the tabs move to a bottom bar, pages become one column, and a photo's details or the
upload queue fill the screen. Built for the field, where you pick the species of what you just shot and see what
is around you on the map.

<p align="center">
  <img src="docs/screenshots/catalogue-phone.webp" alt="The Catalogue on a phone" width="30%">
  <img src="docs/screenshots/photo-phone.webp" alt="A photo's details on a phone: species, when and how it was taken, and its position" width="30%">
  <img src="docs/screenshots/upload-phone.webp" alt="The Upload tab on a phone: the species of the batch, and a RAW+JPEG pair waiting for a decision" width="30%">
</p>
<p align="center">
  <img src="docs/screenshots/places-phone.webp" alt="The Catalogue grouped by place on a phone" width="30%">
  <img src="docs/screenshots/species-phone.webp" alt="The Species tab on a phone" width="30%">
  <img src="docs/screenshots/near-me-phone.webp" alt="The Near me tab on a phone: a map, and the species usually found there, photographed or not yet" width="30%">
</p>

## Concepts

- **Photos and files.** A photo is one shot. It has an original file, a browser-viewable preview when the original
  isn't one (RAW, HEIC, TIFF) and a thumbnail. Previews and thumbnails carry no metadata, so a GPS position never
  leaves with them. Uploads are limited to 40 MB per photo and 70 MB for RAW, both configurable. The same file is
  never stored twice.
- **RAW+JPEG pairs.** Cameras that write both give two files with one name (`DSC_0412.NEF` and `DSC_0412.JPG`).
  Uploaded together they make one photo: the RAW is the original, the camera's JPEG the preview.
- **Species.** One shared list, each species with its scientific name and its English and Portuguese names (one of
  the two at least). A photo can show several species. Search matches any of the names, ignoring case and accents.
- **Where and when.** The position comes from the camera's GPS, or you pick it on the map in the photo's details.
  The time zone comes from the camera when it records one, otherwise from the position, so "08:42" means the
  local time the photo was taken. A photo without a date can be given one in its details; for a photo
  whose camera clock was wrong, the API takes the corrected date, and the UI for it comes later.
- **Trash.** Deleted photos, species and locations stay in a trash for 30 days before they are purged, and can be
  restored meanwhile with `python -m app.cli restore`. Deleting is through the API or the command line for now;
  the UI for it comes later.

## Quick start

You need Docker with Compose. Clone, set two secrets, start, create your login:

```bash
git clone https://github.com/MatiasN/Birdography.git
cd Birdography
cp .env.example .env    # set POSTGRES_PASSWORD and SECRET_KEY, see below
docker compose -f docker-compose.yml up -d --build
docker compose exec backend python -m app.cli create-user you@example.com
docker compose exec backend python -m app.cli import-species   # the species list
```

Generate `POSTGRES_PASSWORD` and `SECRET_KEY` with `python -c "import secrets; print(secrets.token_urlsafe(32))"`;
the backend does not start with the placeholders. Database migrations run when the backend starts.

Open http://localhost:3000, or `http://<this machine's address>:3000` from a phone on the same network, and log
in. Only the web UI is published; the API is behind it at `/api/` and the database is not reachable from outside.
Set `BIND_ADDRESS=127.0.0.1` to keep the UI to this machine. To serve it over HTTPS, put a reverse proxy in front
and set `SECURE_COOKIES=true` and `TRUSTED_PROXIES`; for your own devices,
[Tailscale](CONTRIBUTING.md#https-with-tailscale) is the simplest way.

**Where your data is.** Photos are in `./data/photos` (`UPLOAD_DIR`) and the database in the `db-data` volume.
Back both up with `scripts/backup.sh` and bring them back with `scripts/restore.sh`.

**Updating.** `git pull`, then the same `docker compose … up -d --build`; migrations apply on start.

**Settings.** Upload limits, session length, registration, the request limit of the web server and more are
environment variables in `.env`, listed in [CONTRIBUTING.md → Settings](CONTRIBUTING.md#settings).

## Stack

| Layer    | Tech                                                |
|----------|-----------------------------------------------------|
| Backend  | Python, FastAPI, SQLAlchemy, Alembic                |
| Database | PostgreSQL + PostGIS                                |
| Frontend | React, TypeScript, Vite, Tailwind CSS, shadcn/ui    |
| Maps     | Leaflet, supercluster, OpenStreetMap tiles          |
| Images   | ExifTool, Pillow, pillow-heif                       |
| Deploy   | Docker Compose, nginx                               |

## Development

`scripts/dev.sh up` starts a disposable local stack with a dev login and 100 photos of real birds around Portugal,
apart from any real install; see [Dev stack](CONTRIBUTING.md#dev-stack). [CONTRIBUTING.md](CONTRIBUTING.md) also
covers running the backend and frontend by hand, the API, migrations, tests (100% coverage on both sides) and the
design decisions behind each part, written up in [docs/plans](docs/plans). The screenshots above come from the dev
stack: `scripts/screenshots.sh` retakes them. The bird photos in the dev stack and the screenshots are from Pixabay; the photographers
are credited in [backend/devtools/samples/CREDITS.md](backend/devtools/samples/CREDITS.md).

## What's next

Phase 3, which tracks the species you haven't photographed yet, is done but for the last stats on the profile page:
species by family and the most-photographed places. Phase 4, under way, makes the app faster and more useful in the
field. The full plan, with what is done, is in [ROADMAP.md](ROADMAP.md). Ideas and feedback are welcome in
[issues](https://github.com/MatiasN/Birdography/issues).

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

- Map tiles and the time zone boundaries are built from [OpenStreetMap](https://www.openstreetmap.org/copyright)
  data, © OpenStreetMap contributors, licensed under the [ODbL](https://opendatacommons.org/licenses/odbl/).
- Time zones from positions: [tzfpy](https://github.com/ringsaturn/tzfpy) (MIT), whose zone boundaries come from
  [timezone-boundary-builder](https://github.com/evansiroky/timezone-boundary-builder).
- Countries and regions: [Natural Earth](https://www.naturalearthdata.com/) (public domain), grouped and coded the way
  eBird does.
- Towns and villages in the map's search: [GeoNames](https://www.geonames.org/), licensed under
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Species, their order and English names: AviList Core Team, 2026.
  [AviList: The Global Avian Checklist, v2026](https://doi.org/10.2173/avilist.v2026), licensed under
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Species usually found in an area:
  [EOD – eBird Observation Dataset](https://doi.org/10.15468/aomfnb), Cornell Lab of Ornithology, via
  [GBIF](https://www.gbif.org), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The app shows
  how often species were reported, not the reports.
- Portuguese names: P. Alves, G. Elias, J. Frade, P. Nicolau and J. Pereira,
  [Aves do Mundo – Lista de Nomes Portugueses](https://avesdomundo.info/), as published in the multilingual edition of
  the [IOC World Bird List v15.2](https://www.worldbirdnames.org/) (F. Gill, D. Donsker and P. Rasmussen, eds, 2026),
  licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The two lists are joined by scientific name
  in [backend/app/species.csv.gz](backend/app/species.csv.gz), with a capital first letter. A few names that edition lacks
  are in [backend/app/names_pt.csv](backend/app/names_pt.csv), each with the page it is from.
- Metadata: [ExifTool](https://exiftool.org/) by Phil Harvey.
- RAW test fixtures: camera samples from [raw.pixls.us](https://raw.pixls.us/), dedicated to the public domain under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Contributors are listed on each sample's page; the
  files used are in [backend/tests/fixtures/raw](backend/tests/fixtures/raw/README.md).
- Icons: [Lucide](https://lucide.dev/) (ISC). Typeface: [Inter](https://rsms.me/inter/) (OFL).

## License

[MIT](LICENSE)
