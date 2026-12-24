# Plan 0014: Species from Lightroom keywords

Status: built, decisions to confirm in the pull request · Roadmap: [Phase 4](../../ROADMAP.md#phase-4-integrations--polish), "Lightroom keywords on upload" · Date: 2026-12-24

A photo already tagged in Lightroom arrives with its species.

## 1. What is read

| Tag | Written by |
|---|---|
| `XMP-dc:Subject` | Lightroom, digiKam, darktable, Bridge: a flat list, with a keyword's parents and synonyms when exported |
| `XMP-lr:HierarchicalSubject` | Lightroom: paths, `Birds\|Kingfishers\|Common Kingfisher` |
| `IPTC:Keywords` | older files and editors |

ExifTool already read them all: they are in `photos.exif`. Lightroom only puts keywords in a file when it exports it,
or when *Save Metadata to File* is used (or *Automatically write changes into XMP* is on).

## 2. How a keyword becomes a species

- The whole keyword must be a species' English, Portuguese or scientific name, ignoring case, accents and hyphens. "Heron" is
  no species, "grey heron" is.
- A name two species share says nothing on its own.
- Several keywords can name several species; the photo gets them in that order.
- **Species picked in the Upload tab win.** Keywords only count when none was picked.
- The other keywords are shown in the photo's details, so an unmatched "Gray Heron" can be fixed there.

For photos uploaded before this, or before the species list was imported: `python -m app.cli tag-from-keywords`. It
only touches photos without a species, and doesn't need the files.

Matching 15 keywords against 11,201 species takes about 35 ms.

## 3. Limits

- **Names must be the ones Birdography has:** eBird's UK English and Portugal Portuguese. "Gray Heron" and "Common Loon" are
  American, so they only match when the scientific name is there too. Loading eBird's American names as well would
  fix it.
- **RAW files:** Lightroom writes their keywords to an `.xmp` file next to the RAW, which can't be uploaded yet. DNG,
  JPEG, TIFF and HEIC carry them inside.

## 4. Decisions

| # | Decision | Alternative |
|---|---|---|
| D1 | Whole names only | Partial matches ("Kingfisher" → every kingfisher), which would guess |
| D2 | Picked species win over keywords | Both together |
| D3 | Keywords are read-only here | Editing them, and writing species back into files: the separate Lightroom integration |

## 5. Next

1. `.xmp` files uploaded with their RAW, paired by name like RAW+JPEG.
2. American English names.
