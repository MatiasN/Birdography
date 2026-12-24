"""The keywords Lightroom and other editors save into a photo (plan 0014).

Editors write them as a flat list (`dc:subject`, and IPTC `Keywords` in older files), and Lightroom also as paths,
"Birds|Kingfishers|Common Kingfisher". `species.from_keywords` finds the species they name.
"""

from collections.abc import Iterator

FLAT = ("XMP-dc:Subject", "IPTC:Keywords")
PATHS = "XMP-lr:HierarchicalSubject"


def read(tags: dict) -> list[str]:
    """Every keyword in a photo's tags (`photos.exif`) once, whatever its case: the flat ones in their order, then
    what only the paths have."""
    words = [word for key in FLAT for word in _values(tags.get(key))]
    words += [part for path in _values(tags.get(PATHS)) for part in path.split("|")]
    found = {}
    for word in words:
        if word := word.strip():
            found.setdefault(word.casefold(), word)
    return list(found.values())


def _values(value) -> Iterator[str]:
    """ExifTool gives one keyword as it is and several as a list, and writes "2026" as a number."""
    for item in value if isinstance(value, list) else [value]:
        if item is not None:
            yield str(item)
