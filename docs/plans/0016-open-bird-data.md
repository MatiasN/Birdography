# Plan 0016: Open bird data, Likely near me and regional checklists

Status: approved, built but for 1b and *Feeling lucky?* (step 6) · Roadmap: [Phase 3](../../ROADMAP.md#phase-3-gap-tracking) · Date: 2026-12-25

Birdography's own features move from the eBird API to data anyone may use for any purpose. Live eBird sightings stay as an
option for installs with their own key. *Near me* becomes **Likely near me**: the
species usually found around a place at this time of year, instead of the latest reports. The same data gives the regional
checklists.

## 1. Why

The eBird API may only be used non-commercially without eBird's written permission. That limits what anyone can do with an
MIT-licensed app that depends on it. It isn't only Near me: the species list (`import-taxonomy`) comes from the
same API. Open data also needs no key, so both features work on a fresh install.

Live sightings are still worth having for someone who runs Birdography for themselves, which eBird's terms allow. So
eBird becomes a source an install can add, not one the app needs.

## 2. Sources

| For | Source | Licence |
|---|---|---|
| Where and when species are seen | [eBird Observation Dataset](https://doi.org/10.15468/aomfnb), published by eBird on GBIF once a year, through the [GBIF API](https://techdocs.gbif.org/en/openapi/) | CC BY 4.0 |
| Species, order, English names | [AviList](https://www.avilist.org) or the [IOC World Bird List](https://www.worldbirdnames.org/new/ioc-lists/) | CC BY |
| Portuguese names | The IOC list's multilingual edition or Wikidata (CC0), and a list of our own for the gaps | To check; ours is free for any use |

Every source is credited on the pages that use it and in the README.

Checked on 2026-12-25 with real requests, no key:

- 25 km around Lisbon, Decembers of 2016 to 2025: 138,733 records, with the number per species in one answer.
- Portugal, all years: 11.5 million records and several hundred species, the rarest with a single one. So rarities can be
  told from regular species, which the eBird API's region list could not do.
- The dataset ends on 2025-12-31. **It says what is usual, never what is there today.**

GBIF limits rapid or numerous searches (HTTP 429) without giving a number, so answers are kept (section 4).

## 3. Likely near me

- The place is chosen as now: your position, a search or the map; 10, 25 or 50 km.
- Species reported there in this calendar month over the last 10 years, the most reported first, each marked as
  photographed or not. *All · Missing · Photographed* stays. The days, *latest* and
  hotspots belong to live sightings (section 5).
- A month can be picked, to plan a trip.
- Shown as *Very likely · Likely · Possible*, from how often a species is reported compared with the most reported one
  there. **Not a percentage:** that needs the number of checklists, which GBIF doesn't return directly. And common,
  easily seen birds are reported more, so the order is a guide and the page says so.
- *Feeling lucky?* becomes the first missing species of this list. As built, it is a button above the list. With a live
  source and in the current month it also says when and where that species was reported: its latest report, or the
  nearest one, as the user picks. The nearest is one more question to the source, asked only then. The report never
  changes which species it is (section 5).
- The map shows the search area; single sightings are on it only with a live source.

GBIF is told the position rounded to about 1 km, the radius and the month. Nothing about the user or their photos.

## 4. Storage and matching

- `species.gbif_key` is new: GBIF's number for the species, found by scientific name when the list is imported.
- `area_species` keeps each answer: the area (a rounded circle and month, or a region), the species, the number of records and
  when it was fetched. The data changes once a year, so an answer is good for 90 days, and an old one is used
  when GBIF can't be reached.
- Lists disagree on some species (splits, lumps, renames). Those that don't match are counted and shown as "not in your
  species list", never dropped silently.
- **Existing installs:** the import finds species by scientific name and keeps their ids, so photos keep their species.
  Any that don't match stay as they are and are listed, as `import-taxonomy` does today. Names, codes and order from
  an earlier eBird import are replaced or cleared, since they came from the API; names you typed yourself are kept.

## 5. Sources as plug-ins

Two small interfaces in `app/sources/`, and the pages know only these:

| Interface | Answers | Sources |
|---|---|---|
| `Usual` | the species of an area and month, or of a region, with counts | `gbif`, always there |
| `Live` | the latest report of each species around a place, with its date and spot; and of one species, the latest at each spot | `ebird`, only with `EBIRD_API_KEY`; none otherwise |

- **Without a key, nothing of eBird's API is called, stored or shown.** The app is complete without it.
- **With a key**, Likely near me gets a *Seen lately* view: today's Near me, credited to eBird. The key belongs to whoever runs
  the install, and so do eBird's terms: non-commercial use only, unless eBird agrees otherwise. The README and
  `.env.example` say so next to the setting.
- The two are never mixed: live reports don't change the likely list or the checklists, and stay in memory for 30 minutes as
  now, never in the database.
- eBird's species are matched to the list by scientific name, so no eBird codes need to be stored.
- A source is one file with its own tests and its own credit line. No plug-in loader or settings page: two interfaces
  don't need one.

## 6. Regional checklists

- `GET /checklists/{region}`: the region's species, with your photos taken there. A species you photographed there that isn't on
  the list is added.
- Species tab: a region picker. *Everywhere* is today's page and is the life list. A region shows
  "84 of 312 photographed" and *All · Photographed · Missing*.
- **Rarities** are listed apart and not counted as missing. To start with: under 1 in 10,000 of the region's records.
- Countries first. Regions (`PT-11`) need our codes matched to eBird's names of them, a table built by a script as in
  plan 0011. GBIF also has a continent filter, to be tried.

## 7. Steps

One pull request each.

| Step | What |
|---|---|
| 1a | Species list from an open source: compare the candidates, confirm their licences, import, match existing species, and list the species without a Portuguese name |
| 1b | Those names added by hand, in reviewable batches, common species in Portugal first |
| 2 | `app/sources/gbif.py` (`Usual`), `gbif_key` and `area_species`: ask, keep, refresh; tests never call GBIF |
| 3 | Likely near me: API and page |
| 4 | `Live`, with eBird behind it as *Seen lately*; remove `import-taxonomy`'s eBird download and clear the stored eBird codes |
| 5 | `GET /checklists/{region}` for countries, then regions |
| 6 | Region picker in the Species tab, and *Feeling lucky?* |

Until step 4 is merged, the species list and Near me still depend on the eBird API, and its non-commercial terms apply to
every install. After it, they apply only to installs that set a key. An install that already ran `import-taxonomy` must
also run the new import.

**Step 1a, as built.** AviList v2026 (CC BY 4.0) is the list: the IOC's ended with version 15.2, in favour of AviList.
Portuguese names are the IOC 15.2 multilingual edition's (CC BY 3.0), which credits *Aves do Mundo*; 208 of the 11,172
species have none. The list ships with the app, since both licences allow it, so `import-species` needs no internet.
AviList also gives Cornell's species codes under its own licence, so the codes stay, now from there, and D6's links need
no other source. It has none for 28 species it draws differently from eBird, found by scientific name instead. It also
joins some species eBird splits, such as Balearic and Yelkouan Shearwater, and Carrion and Hooded Crow.

**Step 1b, first batch.** `backend/app/names_pt.csv` has the names added by hand with the page each is from, and
`import-species` uses one only where the open list has none. The first 14 are species of Portugal, Europe and the
Portuguese-speaking countries. Two of Europe's have no Portuguese name in the sources found, and stay empty: the Canary
Islands Robin and the Maghreb Wheatear.

**Step 2, as built.** `species.gbif_key` isn't needed. GBIF's own list joins some of eBird's species, but it can also
count by the name eBird gave (`verbatimScientificName`), and those match the species list better: 77 of the 10,829
species in the whole dataset have another name there, among them the Eurasian Wren. `backend/app/sources/ebird_names.csv` lists
those 77 with their name in the species list, so all of them are found. Where the list joins two of eBird's species, such
as Carrion and Hooded Crow, their reports are added up. Answers hold at most 1,000 species, so larger ones are fetched in
parts. `area_species` has one row per area, with the reports of all its species, stored by name: a species added to the list
later is then found in answers kept before.

**Step 3, the API as built.** `GET /near/likely` compares each species' reports with those of the most reported one there:
*Very likely* from a quarter, *Likely* from a twentieth, *Possible* from a hundredth. Below that is a fourth level, *Rarely
reported*. Around Lisbon in December that is half of the 274 species, many of them with one report in ten years, and
calling those possible would mislead.

**Step 3, the page as built.** Near me keeps its name and has two views: *Usual*, which it opens with, and *Seen lately*, the
Near me of before. Section 5 has that second view arrive in step 4; having it now means nobody loses their live sightings in
between. Without a key it still says how to get one, until step 4 hides it.

**Step 4, the species list as built.** `import-taxonomy` is gone. `import-species` clears the codes and order an earlier
eBird import left where AviList has none: on its 28 species without a code, and on the species only eBird has. Those keep
their names and photos, and can now be merged into a species of the list. A code typed by hand stays. The dev stack's
sample photos take their species from the list too.

**Step 4, live sightings as built.** `app/sources/ebird.py` is used only with `EBIRD_API_KEY`; `GET /near/sources` tells the
page, which has no *Seen lately* without it and no longer says how to get a key: `.env.example` and CONTRIBUTING do.
Sightings are matched by scientific name, with the same table as GBIF's names, so eBird's codes are no longer used. Where
the list joins two of eBird's species, the latest report counts. `Usual` and `Live` are two functions with one source
each, not classes: another source would be the time for more.

**Step 5, countries as built.** `GET /checklists/{region}` answers for countries, from the last 10 years like Likely near
me (D4), kept in `area_species` under the country's code. Under 1 in 10,000 records isn't enough to call a species a
rarity: in Brazil that is 1,023 of 1,837 species, and in the United States any with fewer than 80,000 reports. So a
rarity must also have under 500 reports. That leaves about 310 regular species in Portugal, 400 in Spain, 300 in the
United Kingdom and 860 in the United States. It still calls some scarce residents of Portugal rare, and in countries such
as Brazil many species of places few people visit; the reports alone can't tell those from vagrants.

**Step 5, regions as built.** GADM isn't needed: the reports have eBird's own name of the region (`stateProvince`), and GBIF
can count by it. That also keeps the reports from beaches and boats, which GADM's areas leave out (4% of Lisboa's), and
avoids GADM's licence, which doesn't allow redistribution. Of our 3,441 regions, 2,283 have the same name there;
`app/sources/ebird_regions.csv` has the names of about 920 others, matched by how they are written and where some of their
reports are. Compared with the codes in Cornell's auk package, as in plan 0011, all but a few of the names in both agree; the
rest are places the two divide differently. About 240 regions have no reports: eBird follows Vietnam's 34 provinces of 2025,
and has 87 of Slovenia's municipalities where the map has 194. The rule for rarities is the countries', and leaves 225
regular species in Lisboa, 168 in Bragança and 119 in Madeira.

**Step 5, continents as built.** `GET /checklists/Europe` asks for the continent's countries together, not with GBIF's
continent filter: that one goes by the position, so it puts the Canary Islands' reports in Africa, while the photos taken
there are in Spain, so in Europe (plan 0011, D4). A rarity must have under 100 reports on a continent, not
500, or the birds of a small part of it would be rarities: Zino's Petrel of Madeira has 455 in Europe. Of the species
under 100 in Europe, none is regular in a country of it with 20 reports or more there. That leaves 769 regular species
names of the 1,225 reported in Europe, 2,137 of 2,560 in Africa and 3,288 of 3,569 in South America, some frequent
vagrants among them. The first answer takes GBIF up to 4 seconds. The `region` filter of the photos takes a continent
too.

**Step 6, the region picker as built.** The picker is a button beside the tab's title. It lists the continents and finds
countries and regions by name (`GET /checklists?q=`); Near me's search can't be used, since it leaves out countries whose
regions have the shapes, such as Portugal. The region and *All · Missing · Photographed* are kept in the address.
*Missing* leaves rarities out; the other two list them after the regular species. *Everywhere* is the page as it was,
which is the life list.

## 8. Decisions

| # | Decision | Alternative |
|---|---|---|
| D1 | eBird's API is optional, for live sightings only | Removed: simpler, but self-hosters lose something they may use. Or an option for the species list too: two lists to keep in step |
| D2 | Asked through the API when needed | The whole dataset downloaded: over a billion records |
| D3 | Only eBird's dataset on GBIF | Every dataset there: more recent records, but mixed licences, some non-commercial |
| D4 | The last 10 years | All years: more records, and birds that are gone |
| D5 | Portuguese names an open list lacks are looked up and added by hand, in a file in the repository with the source of each name; until then the English name shows | Only the English name, for good |
| D6 | Species pages link to eBird.org, as a plain text link; other bird sites can be added the same way | No links |

For D5, a name is looked up in Portuguese sources first (field guides, SPEA, published checklists) and never made up: one that
can't be found stays empty. eBird is a last resort for single names, read one by one; its list is never copied or
imported in bulk, which its terms don't allow.

For D6, the links live in one small table (site, address pattern), so adding one is a line. No logos, and nothing that
suggests those sites endorse Birdography. The address needs eBird's code, which Wikidata may provide under CC0; to check in
step 1a, else the link goes to a search.

## 9. Not here

- **Sightings shared by Birdography's own users**, to add recent ones over time. It would be one more
  `Live` source. It needs its own plan: strictly opt in,
  a licence users agree to, rounded positions, and nests and sensitive species hidden.
- Importing your own eBird checklists from a CSV file (Phase 4): your data, not the API.
