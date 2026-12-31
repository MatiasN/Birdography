# Plan 0019: Keywords of RAW files, and American names

Status: proposed, merging it approves it · Roadmap: [Phase 4](../../ROADMAP.md#phase-4-integrations--polish), "Lightroom keywords of RAW files" · Date: 2026-12-29

The two gaps plan 0014 left (its §5): a RAW tagged in Lightroom arrives with its species, and "Gray Heron" is a Grey
Heron.

## 1. What happens today

- Lightroom doesn't write into a RAW (other than DNG): its keywords go to an `.xmp` file beside it. The Upload tab
  has no use for that file, so the RAW arrives without a species.
- Keywords match the names Birdography has. Lightroom users with American names only get a match when the scientific
  name is a keyword too.

## 2. American names

AviList's spreadsheet, which the species list is already built from, has them in the column *English name: Clements
v2026*. Compared with AviList's names the way keywords are (ignoring case, accents and hyphens), over its 11,172
species:

| | Species |
|---|---|
| With another name in Clements | 877 |
| of which only Gray for Grey | 266 |
| Whose Clements name is another species' AviList name | 0 |
| Clements names shared by two species | 0 |
| Without a Clements name | 28 |

So they can be added without making any name ambiguous.

- A new column `species.name_en_us`, filled only where the name differs (migration). `build_species.py` writes it to
  the list and `import-species` loads it.
- `species.from_keywords` compares it too, and `Photo.keywords` doesn't list it among the unmatched words.
- The species search finds it, so typing "gray heron" works. The name shown stays the one chosen on the profile page.
- After updating, run `import-species` and then `tag-from-keywords`, which gives photos already there their species.

## 3. The `.xmp` file

### In the Upload tab

- Dropped or picked with its RAW, it is paired by name, any case: `DSC_0001.xmp` (Lightroom) or `DSC_0001.NEF.xmp`
  (darktable, digiKam).
- It also joins a RAW still waiting in the list, as a JPEG does, and works with a RAW+JPEG pair.
- The row shows "+ DSC_0001.xmp". Species picked in the tab still win over keywords.
- An `.xmp` without its RAW gets a row saying so and is not sent.

### On the server

- `POST /photos` takes it in an optional `sidecar` field. The main file must be RAW (else 400), the sidecar XMP by its
  content (else 415) and at most 4 MB (else 413). The nginx limit has room for it.
- **It is kept**, as a fourth kind of `photo_files`, `sidecar`. `reread-metadata` rewrites `photos.exif` from the
  files, so keywords read once and not kept would be lost there. The trash, `verify-files` and the backups go through
  `photo_files` and need no change. The migration only widens the check on `kind`.
- ExifTool reads it into the same tags as a photo's own (`XMP-dc:Subject`, `XMP-lr:HierarchicalSubject`), checked with a
  hand-written file in Lightroom's format. Those replace the RAW's in `photos.exif` when the sidecar has any, so
  matching, the photo's details and `tag-from-keywords` work as they are.
- Everything else in it is ignored: rating, edits, date, position (D3).
- A sidecar ExifTool can't read never fails the upload, like any metadata.
- `GET /photos/{id}/file` doesn't serve it and a photo's `files` leave it out: it may hold the position and the camera's
  serial number, and nothing needs it.

## 4. Steps

One pull request each, in this order, each with its tests and useful alone:

| Step | What |
|---|---|
| 1 | American names: column and migration, list rebuilt, matching and search |
| 2 | The API: the `sidecar` field, the new kind of file, `reread-metadata`; CONTRIBUTING |
| 3 | The Upload tab: pairing, the row, an `.xmp` alone; README; the roadmap item ticked |

Step 1 needs the AviList spreadsheet, whose SHA-256 the script checks, and the IOC one (`Multiling IOC 15.2.xlsx`),
which the script reads as well. AviList's site turns scripts away, so they are downloaded by hand.

Before step 3 is merged, one real RAW with the `.xmp` Lightroom Classic wrote for it should be tried by hand.

## 5. Decisions to confirm

| # | Proposed | Alternative |
|---|---|---|
| D1 | Keep the `.xmp` file | Only its keywords, in a column of their own: no fourth kind of file, but nothing else could be read from it later |
| D2 | American names are matched and searched, not shown | A third choice of name language on the profile page |
| D3 | Only keywords are read | Also the position, when the RAW has none: useful if you place photos on Lightroom's map, and could be a step 4 |
| D4 | Only with a new upload | Also for a RAW already in the catalogue, which now answers "Already in your catalogue": the way to tag old photos or send changed keywords, but it needs its own endpoint and rules for species set by hand |
| D5 | Only beside a RAW | Beside a JPEG too: darktable writes one, Lightroom puts the keywords in the JPEG |

## 6. Not here

- Writing species back to `.xmp` files.
- BirdLife's English names ("Eurasian Buzzard"), also in the spreadsheet.
