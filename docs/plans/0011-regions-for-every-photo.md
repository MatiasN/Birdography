# Plan 0011: Regions for every photo

Status: built, decisions to confirm in the pull request · Roadmap: [Phase 2](../../ROADMAP.md#phase-2-locations--species), second item · Date: 2026-12-24

Every photo with a position gets the region it was taken in ("Lisboa, Portugal"), under eBird's region code
(`PT-11`), so Phase 2 can group by place and Phase 3 can compare with eBird's species list of a region.

## 1. Where the regions come from

| Source | Why (not) |
|---|---|
| eBird's API (`/ref/region/...`) | Lists regions and their codes but has no shapes, needs a key, and would be asked for every photo |
| An online geocoder (Nominatim) | Sends the position of every photo to someone else, needs internet, and gives other codes |
| **[Natural Earth](https://www.naturalearthdata.com/), 1:10m states and provinces** | Public domain, so it can ship with the app; carries ISO 3166-2 codes, which eBird's are based on. Works offline |

Natural Earth divides some countries more finely than eBird: 101 departments in France, 232 districts in the UK.
`backend/scripts/build_regions.py` joins those into eBird's regions, fixes the codes that differ and names the
result. It writes `backend/app/regions.csv.gz` (2.2 MB): 3,693 countries and regions with their shapes.

**How sure the codes are.** eBird's list needs an API key, so the codes were compared with the list in Cornell's
own [auk](https://github.com/CornellLabofOrnithology/auk) package, from 2018: 2,969 of its 3,145 regions are there
under the same code, all of Portugal's and Spain's among them. France is the big difference (22 of the 176), because
eBird has moved to the 2016 regions since (`FR-PAC`, seen on ebird.org). The rest are countries redivided since 2018
or divided differently on the map: Puerto Rico's municipalities (kept as one region), parts of the Bahamas, Libya
and Azerbaijan. Once there is an eBird key (Near me), the whole list can be checked against the API.

**Mixed up codes, corrected 2026-12-26.** Having the right codes doesn't mean each is on the right shape. Wikidata has a position for 3,088 of
them, and in a few countries it was inside another region; Natural Earth's own second name for the shape (`gn_name`)
said the same. Regions had changed places in Afghanistan (Paktia and
Paktika), Ecuador (Napo and Tungurahua), Eritrea (four), Guyana (eight), Latvia (Sala and Salacgrīva), Russia (Moscow and
the region around it) and Slovenia (Podčetrtek and Bistrica ob Sotli). Lachin in Azerbaijan was called Lankaran, and a
district of Ulaanbaatar was Govisümber. Four more had only the wrong name, or one they shared: Rasinski, Tashkent
(city), Bắc Kạn and Hưng Yên. `BY_SHAPE` and `NAMES` in the script correct them, and migration 0006 does it for existing
installs. What is left of that comparison are islands, positions next to a border, and Iran, whose codes ISO has numbered
anew since: eBird's in 2018 were the old ones, and those stay.

## 2. Finding a photo's region

`regions.code_at(lat, lon)` (`app/regions.py`) is an SQL expression, assigned by `exif.set_point`, the one place a
photo's position is written. Uploads, a spot chosen on the map, `reread-metadata` and the dev seeder all get it
without doing anything, and the region can't get out of step with the position.

1. The shape that holds the position.
2. Else the nearest one within **50 km**: beaches and islets the map leaves out (the Farilhões), and boat trips
   along the coast.
3. Else none. A pelagic trip 100 km out has no region.

Within a kilometre or two of a border the result can be the neighbour's, since the map is drawn at 1:10 000 000.

## 3. Storage

- `regions`: `code` (key), `country_code`, `name`, `continent` (countries only), `shape`. One table for countries
  and regions, the same for all accounts, filled by migration 0002. It adds about 10 MB to the database.
- `photos.region_code`: the region, or the country where eBird has no regions (Gibraltar). The country is the part
  before the hyphen, so a filter on `PT` covers `PT-11`.
- The migration also gives photos already in the catalogue their region.

## 4. API and UI

- `GET /photos` and the rest carry `region: {code, name, country_code, country, continent}`, or null.
- `region=PT-11` or `region=PT` filters the list, the map points and the summary.
- `GET /photos/regions` lists the regions you have photos in, with counts.
- Catalogue: a **Region** filter next to the camera's, countries with their regions indented. Kept in the URL like
  the others (`?region=PT-11`).
- Photo details: "Lisboa, Portugal" above the map.

## 5. Decisions

| # | Decision | Alternative |
|---|---|---|
| D1 | Shapes ship with the app | Download on install, like the taxonomy. Not needed: Natural Earth allows redistribution |
| D2 | 50 km for "nearest" | Less gives beaches but no boat trips; eBird itself goes out to 200 nautical miles |
| D3 | Region names in the local language ("Lisboa", "Andalucía"), country names in English like the UI | English names for all |
| D4 | One continent per country, as on the map: Russia in Europe, Turkey in Asia, the Canaries in Europe with Spain, Hawaii in North America | A continent per region, which would list Spain under Africa too |
| D5 | Disputed places follow eBird's codes, because that is what the checklists use | |
| D6 | Region filter also takes a whole country | |

## 6. Not here

- Counties and municipalities (eBird's third level).
- Correcting a region by hand near a border. Moving the photo on the map does it.
- Grouping by region: plan 0012.
