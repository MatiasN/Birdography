# Roadmap

Where Birdography is heading. Each phase maps to a GitHub milestone, and each item should become an issue linked from here.

**Where it stands (2027-01-01):** Phases 1, 1.5, 2 and 2.5 are done. Phase 3 lacks the last part of the profile stats, and Phase 4 is under way.

Plans can change. Ideas and feedback are welcome in [issues](https://github.com/MatiasN/Birdography/issues).

## Phase 1: Catalog & basic map

Photo handling, species data and a first look at the map.

- [x] Database schema (PostgreSQL + PostGIS), see [plan 0001](docs/plans/0001-phase1-database-schema.md):
  - photos with several files each (original, preview, later thumbnails) and camera settings as columns
  - several species per photo
  - species with English, Portuguese and scientific names, eBird code and taxonomic order
  - user override of the taken date, for misconfigured camera clocks
  - trash with 30-day retention for photos, locations, species and accounts; deleting a species or location unlinks its photos until restored
  - duplicate uploads rejected by content hash
  - naming convention for constraints and indexes, offline-capable Alembic, `alembic check` in CI
- [x] Photo upload API: JPEG, PNG, TIFF, HEIC, WebP and RAW (NEF, CR2, CR3, ARW, DNG, RAF, ORF, RW2, PEF); 40 MB limit, 70 MB for RAW; detection by content; RAW preview and thumbnails extracted with ExifTool, see [plan 0002](docs/plans/0002-phase1-photo-upload-api.md)
- [x] Real RAW test fixtures: CC0 samples from raw.pixls.us (NEF, CR3, ARW, DNG) under `backend/tests/fixtures/raw/`, shrunk to their metadata and embedded JPEGs; they cover content detection of extension-less files, embedded preview extraction and the RAW upload limit, see [plan 0003](docs/plans/0003-phase1-raw-fixtures-and-exif.md)
- [x] EXIF extraction with ExifTool: GPS, local timestamp with offset, camera settings; offset derived from the GPS position (or a spot chosen on the map) when the camera records none; RAW dimensions from the crop tags rather than the sensor size, see [plan 0003](docs/plans/0003-phase1-raw-fixtures-and-exif.md)
- [x] RAW+JPEG pairs uploaded as one photo (the camera JPEG becomes the preview, without its metadata); the Upload tab compares the two files' date and camera before sending and holds a pair that looks like two shots until you keep or separate it, see [plan 0008](docs/plans/0008-phase1.5-ui-overhaul-part2.md) §19
- [x] Photo catalog UI; filters by species, date and camera in the API (the UI filters arrive with Phase 1.5 → Catalogue tab)
- [x] Map with photo markers: every located photo, no 200-photo limit; nearby markers join into one showing how many photos it holds, and clicking it lists them, see [plan 0004](docs/plans/0004-phase1-hardening-before-phase2.md) Part F

## Phase 1.5: UI overhaul

A modern look that suits both desktop and phone, and the navigation the next phases fill in. Tabs whose features
arrive later get a placeholder saying what is coming, so the layout is settled before Phase 2 builds on it.
Part 1 is [plan 0007](docs/plans/0007-phase1.5-ui-overhaul-part1.md), Part 2 [plan 0008](docs/plans/0008-phase1.5-ui-overhaul-part2.md).

- [x] Page designs: mockups of every tab (Catalogue, Species, Upload, Map, Near me) and the photo detail, each in a wide-screen and a narrow-screen version, agreed before building them, see [plan 0007](docs/plans/0007-phase1.5-ui-overhaul-part1.md)
- [x] Design foundation: a modern visual style (type, colors, spacing, light and dark themes) and a small set of shared components (buttons, cards, inputs, sheets, empty states) used by every page, see [plan 0007](docs/plans/0007-phase1.5-ui-overhaul-part1.md)
- [x] Adaptive layout: the UI follows the screen it is on; wide screens get a desktop layout (sidebar or top navigation, multi-column pages, details beside the list), narrow screens a phone layout (bottom tab bar, single column, details as full-screen sheets, large touch targets); tabs **Catalogue**, **Species**, **Upload**, **Map** and **Near me**; a profile page opened from the account menu (in the sidebar or top bar on wide screens, behind an avatar on phones) holding account settings and logout, with room for the stats added in Phase 3, see [plan 0007](docs/plans/0007-phase1.5-ui-overhaul-part1.md)
- [x] Catalogue tab: the current photo grid and filters in the new style, with room for the grouping added in Phase 2, see [plan 0008](docs/plans/0008-phase1.5-ui-overhaul-part2.md) §18
- [x] Upload tab: uploading moves out of the catalogue into its own tab; drag and drop or the phone's photo picker, progress per file, and species picked while uploading (search in all three languages, applied to the batch or to one photo, new species added on the spot), see [plan 0008](docs/plans/0008-phase1.5-ui-overhaul-part2.md) §18
- [x] Map tab: unchanged apart from the new style, see [plan 0007](docs/plans/0007-phase1.5-ui-overhaul-part1.md)
- [x] Empty states: a new account with no photos sees what each tab does and how to start, not a blank page, see [plan 0008](docs/plans/0008-phase1.5-ui-overhaul-part2.md) §20
- [x] Polished README: a header with logo and badges (CI, license; the release badge waits for a first release), screenshots of the new UI on desktop and phone (light and dark), a short feature tour, concepts and a cleaner quick start; screenshots taken from the dev stack with `scripts/screenshots.sh`, see [plan 0008](docs/plans/0008-phase1.5-ui-overhaul-part2.md) §21
- [x] Cleanup after Part 1 (code review, 2026-11-16), done in [plan 0008](docs/plans/0008-phase1.5-ui-overhaul-part2.md) §15:
  - Phone safe area: the content's bottom padding (`pb-16` in `Layout.tsx`) and the map's height (`h-[calc(100dvh-7.5rem)]` in `MapPage.tsx`) leave out `env(safe-area-inset-bottom)`, which the bottom tab bar adds to its own height. On phones with a home indicator the bar covers the end of every page and the map's OpenStreetMap attribution. Take both from one bar-height value instead of repeating the numbers
  - `shadcn` devDependency: the app uses only its `shadcn/tailwind.css`, yet 208 of the 288 packages added to `package-lock.json` come only from it. Copy those rules into `index.css`, drop the dependency, and run the CLI with `npx shadcn@<version> add` when a component is needed. `components.json` also points `utils` at `@/lib/utils`, which doesn't exist
  - Unused shadcn code, kept only by direct tests in `ui.test.tsx`: `tooltip.tsx` (the rail shows labels instead), and the parts no page uses in `dropdown-menu` (checkbox, radio, sub-menu, shortcut, group, portal), `avatar` (image, group, badge), `card` (footer, action), `sheet` (trigger, close, header, footer, description) and `alert` (action). Remove them and their tests; `shadcn add` brings them back when a page needs them (plan 0007 §14 kept the copies whole; revisit that)
  - Unused leftovers: `Popup` in `src/test/leaflet.tsx`; the `--chart-*`, `--sidebar-primary*`, `--sidebar-ring` and `--warning-foreground` tokens in `index.css` (charts come with Phase 3's stats)
  - Names and layout of `src/`: `pages/Photos.tsx` and its test are the Catalogue tab, so rename them `Catalogue`; `PhotoDetail`, `GroupPanel` and `InvalidateOnResize` sit loose in `src/` beside `components/`, and `useMediaQuery`/`usePhotoParam` could go in `hooks/` (the folder `components.json` already names); imports mix `@/` (42) and relative paths (70), so pick one
  - Small things: `initial()` lives in `AccountMenu.tsx` and `useLayout` in `Layout.tsx`, and these non-component exports from component files make Vite reload the page instead of hot-swapping them; the comment between the imports in `GroupPanel.tsx` belongs where the panel gets its `key`; Login's `safePath` comment still uses `/photos` as its example and falls back to `/` (a redirect) rather than `/catalogue`; `react-css.d.ts` imports an unused `_ReactCSS` just to be a module (`export {}` does that); the Catalogue's empty state adds a second `<h1>` beside the page's "Catalogue" heading on wide screens
  - Mockups: `frontend/design/` no longer matches the app after the closing cleanups (plan 0007 §17: the sidebar account button's chevron, the upload hint), and `shell.js` repeats the tabs and layout from `nav.ts`/`Layout.tsx`. Re-render them, and after Part 2 decide whether they stay maintained or are frozen as the agreed designs. The PNGs were shrunk with `pngquant` and `oxipng` before committing (19 MB to 5.3 MB); `scripts/mockups.sh` doesn't do that, so a re-render would add full-size files again. Add the step to the script

## Phase 2: Locations & species

Turn the catalog into a field guide.

- [x] Built-in species list: English, Portuguese and scientific names, eBird code and taxonomic order, so the upload picker and the Species and Near me tabs know every species, not only the ones already photographed; first downloaded from eBird, now from open data and shipped with the app ([plan 0016](docs/plans/0016-open-bird-data.md)); searched with your species first, a profile setting for which name comes first, and hand-added species mergeable into those of the list, see [plan 0009](docs/plans/0009-real-sample-photos-and-ebird-taxonomy.md)
- [x] Regions for every photo: continent, country and region (state, district) worked out from its position, using eBird region codes so they match the checklists of Phase 3; a region filter in the Catalogue, see [plan 0011](docs/plans/0011-regions-for-every-photo.md)
- [x] Group photos into location stops, called places in the app: within 1 km, named, renamed and merged by you, see [plan 0013](docs/plans/0013-places-and-grouping.md)
- [x] Catalogue grouping: group by location (continent, country or region, then stop) or by species, under the filters, see [plan 0013](docs/plans/0013-places-and-grouping.md)
- [x] Stop detail: all species photographed at a stop, its map, visits and photos, see [plan 0013](docs/plans/0013-places-and-grouping.md)
- [x] Species page: photos and names in all three languages, with when and where you photographed it; the Species tab lists the species you have photographed, see [plan 0012](docs/plans/0012-species-pages.md)
- [x] Location search: by the name of a place, its region or country, see [plan 0013](docs/plans/0013-places-and-grouping.md)
- [x] Near me tab: species likely around your position or a searched place (recent eBird observations; eBird API key in `.env`, results cached), each marked as photographed or not yet, see [plan 0015](docs/plans/0015-near-me.md)

## Phase 2.5: Hardening

Fixes from a review of all the code on 2026-12-26, to do before Phase 3 goes on; what each one covers, and how it was confirmed, is in [plan 0017](docs/plans/0017-hardening.md).

- [x] The server stays up: slow downloads and slow answers from GBIF no longer hold database connections, login emails have a length limit, and login takes as long for an unknown email as for a known one (step 1)
- [x] An odd file never fails an upload, nor breaks the photo list: metadata out of range, impossible dates, damaged and very large pictures (step 2)
- [x] Wrong requests get a clear 4xx answer instead of a 500, and an account can't delete species others use (step 3)
- [x] GBIF or eBird dropping the connection is handled like any other failure, and Near me and the checklists share the code for "your photos of each species" (step 4)
- [x] The app's files are compressed (537 kB of JavaScript becomes 172) and kept by browsers, and a missing one answers 404 (step 5)
- [x] Pages say when something failed, instead of staying blank or claiming that a species is gone (step 6)
- [x] `photos.py` split: storing an upload in a file of its own (step 7)

## Phase 3: Gap tracking

Track what you still need to photograph.

- [x] Open bird data: the species list and sightings from sources free for any use (AviList and the IOC's Portuguese names, and eBird's yearly dataset on GBIF) instead of the eBird API, which becomes an optional source of live sightings for installs with their own key, see [plan 0016](docs/plans/0016-open-bird-data.md). 194 of the 11,172 species still have no Portuguese name; adding more is on hold until there is a source whose terms allow it
- [x] "Likely near me", now what Near me shows first: the species usually found around a place in a given month, most reported first, each marked as photographed or not, see [plan 0016](docs/plans/0016-open-bird-data.md)
- [x] Regional checklists: the species expected in a continent, country or region, with rarities apart, see [plan 0016](docs/plans/0016-open-bird-data.md)
- [x] Species tab: pick a region and see the species you photographed there and the ones still missing, see [plan 0016](docs/plans/0016-open-bird-data.md)
- [x] "Feeling lucky?" in Near me: the species you have not photographed that is most reported around you at this time of year, with its latest or nearest sighting on servers with live sightings, see [plan 0016](docs/plans/0016-open-bird-data.md)
- [x] Drop a pin in Near me: a visible pin on the map at the spot being looked at, placed with a click or tap and movable by dragging it
- [x] "Missing" filter in Near me: only the species you have not photographed yet that were reported near you in the last 7 days, so a trip can be planned around them, see [plan 0015](docs/plans/0015-near-me.md)
- [x] Life list in the Species tab: with no region picked ("everywhere"), the tab lists every species you have photographed
- [x] Stats on the profile page: totals at the top (species, photos, places) and progress year by year; account settings stay below, see [plan 0018](docs/plans/0018-profile-stats.md)
- [ ] More stats on the profile page: species by family, and the most-photographed places, see [plan 0018](docs/plans/0018-profile-stats.md) (step 3)

## Phase 4: Integrations & polish

Make it fast and useful in the field.

- [x] Lightroom keywords on upload: read the keywords Lightroom saves into a photo, flat or nested (`dc:subject`, `lr:hierarchicalSubject`), match them to species by English, Portuguese or scientific name, tag the photo with the matches and show the others in its details, see [plan 0014](docs/plans/0014-species-from-keywords.md)
- [x] Confirm before upload: photos wait in the Upload tab until you confirm them, one by one or several selected together, so their details can be changed first, see [plan 0020](docs/plans/0020-confirm-uploads-and-spot-picker.md)
- [x] Full-screen map to pick where a photo was taken: opened from its details, with a search and the places you already have, see [plan 0020](docs/plans/0020-confirm-uploads-and-spot-picker.md)
- [x] Name a place when you pick it: the full-screen map asks for a name, optional, when the spot is somewhere new or not named yet, see [plan 0022](docs/plans/0022-naming-and-managing-places.md)
- [x] Choose the place while uploading: the same map in the Upload tab, for every photo still to confirm, for the ticked ones or for one, see [plan 0020](docs/plans/0020-confirm-uploads-and-spot-picker.md)
- [x] Towns in the map's search, in Near me too: 235,000 towns and villages that come with the app, see [plan 0020](docs/plans/0020-confirm-uploads-and-spot-picker.md) §5
- [x] Your favourite photo of a species: the one its thumbnail shows, instead of the newest, starred in the photo's details or on the species' page, see [plan 0021](docs/plans/0021-favourite-photo-of-a-species.md)
- [x] My places: a page opened from the profile with every place, those without a name first, to name and rename them, see [plan 0022](docs/plans/0022-naming-and-managing-places.md)
- [x] American English names: matched in keywords and found in searches, so "Gray Heron" is a Grey Heron, see [plan 0019](docs/plans/0019-raw-keywords-and-american-names.md)
- [ ] Lightroom keywords of RAW files: upload the `.xmp` file beside a RAW with it, paired by name, and read its keywords the same way, see [plan 0019](docs/plans/0019-raw-keywords-and-american-names.md) (steps 2 and 3)
- [x] Date and camera by hand: set the date of a photo that has none, and the camera of one that has none, and find those photos in the Catalogue, see [plan 0023](docs/plans/0023-date-and-camera-by-hand.md)
- [ ] API access for other tools: personal access tokens, created and revoked on the profile page, and endpoints to look up a photo by its content hash and read or set its species, so a photo editor can keep its tags in step with Birdography
- [ ] eBird CSV import/export; the import also fills `ebird_code` and `taxon_order` on species, and brings in your checklist history so locations and target species are filled in
- [x] Distance slider in Near me: from 1 to 50 km instead of three choices, and no guess of how likely a species is where there are few reports, see [plan 0024](docs/plans/0024-near-me-distance-slider.md)
- [x] HTTPS for your own devices: a guide for Tailscale, and a setting to serve the app under a path (`BASE_PATH`), so that it can share an address with other apps; on a phone, "Use my position" needs HTTPS, see [HTTPS with Tailscale](CONTRIBUTING.md#https-with-tailscale)
- [ ] PWA: offline cache, install to home screen
- [ ] Full-text search across notes, tags, locations and names
- [ ] Compression and external storage (NAS, S3-compatible)
- [ ] Batch and resumable uploads: several files per request, chunked transfer for large RAW files
- [ ] RAW+JPEG pairs across uploads: a RAW uploaded after its JPEG (in a later batch, or after the JPEG was already stored as a photo of its own) joins it, the JPEG becoming the preview, instead of making a second photo
- [ ] Trash in the UI: delete photos, species and places, and restore them; today deleting takes the API, and restoring the command line
- [ ] Correct a wrong date in the UI, for a camera whose clock was off; only the API does it today
- [ ] Admin role: browse and restore everyone's trash, change upload limits from the UI instead of the environment
- [ ] Scheduled `purge-trash` inside Docker (compose sidecar or cron in the backend image) instead of a host cron job
- [ ] Prebuilt Docker images: built and pushed to a registry by CI (amd64 and arm64), `image:` in docker-compose.yml so installs can `docker compose pull` instead of building

## Under the hood

Improvements without a phase, to pick up between features. They come from a review of the stack on 2026-12-25, which looked at moving to another language (Rust, Go) and found that these small changes give most of the benefit. The timings are from a small two-core machine.

- [x] Keep one ExifTool process running (`-stay_open`) instead of starting one per call: a RAW upload, preview and thumbnail included, takes 130 to 200 ms instead of 575 to 750 (sample files, on a desktop PC)
- [x] Faster thumbnails: the JPEG decoder reads large photos at a reduced size
- [x] Sharper thumbnails: 640 px on the short side, as WebP and only the part the tiles show
- [ ] Type checking in CI for the backend (mypy or ty), after fixing what it finds: 24 reports from mypy on a first run, not looked at yet
- [ ] Reproducible builds: Docker base images pinned by digest and kept up to date by Dependabot
- [x] Browser caching for previews and thumbnails: they never change, so the browser keeps them for as long as the session lasts, and then checks instead of downloading them again
- [ ] More than one backend worker, for busier installs: the login throttle's counters have to move out of the process first
