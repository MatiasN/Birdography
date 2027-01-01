"""Browser-viewable previews and small thumbnails derived from the uploaded original.

Derived files carry no metadata (no GPS, no serial numbers, no timestamps); only the orientation is kept so
they display upright. Failures here never fail an upload: the photo keeps whatever files exist and the file
endpoint falls back to the original. `backfill-derivatives` retries later.
"""

import io
import logging
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import pillow_heif
from PIL import Image, ImageOps
from sqlalchemy.orm import Session

from app import exiftool, filetypes, storage
from app.db import engine
from app.models import Photo, PhotoFile

# The short side: this fills the widest tile (about 330 px) on a screen with two pixels per point.
# After a change, raise THUMBNAIL_VERSION in the frontend's api.ts too, or browsers go on showing the ones they kept.
THUMBNAIL_PX = 640
# The app's tiles are square or 4:3 and show the middle of a photo, so thumbnails hold no more than that: a tall photo
# is cropped to a square, a wide one to 4:3. A tile of another shape needs these changed and thumbnails made again.
THUMBNAIL_MAX_RATIO = 4 / 3
PREVIEW_MAX_PX = 4096
# Decoding anything over 200 megapixels fails (a derivative failure, not a rejected upload) instead of exhausting
# memory: Pillow only warns up to twice this number.
Image.MAX_IMAGE_PIXELS = 100_000_000

pillow_heif.register_heif_opener()
log = logging.getLogger(__name__)


@dataclass
class Derived:
    saved: storage.Saved
    width: int | None  # None when Pillow can't read the file (stored_jpeg); made derivatives always have it
    height: int | None
    format: str = "jpeg"

    def as_file(self, kind: str) -> PhotoFile:
        return PhotoFile(
            kind=kind,
            path=self.saved.name,
            mime_type=f"image/{self.format}",
            format=self.format,
            is_raw=False,
            size_bytes=self.saved.size,
            sha256=self.saved.sha256,
            width=self.width,
            height=self.height,
        )


def build(photo: Photo) -> list[str]:
    """Add the preview and thumbnail the photo is missing. Returns the names of the files written.

    Idempotent: kinds already present are left alone. Rows are added to `photo.files`, not committed.
    """
    original = photo.file("original")
    ftype = filetypes.TYPES.get(original.format) if original else None
    if original is None or ftype is None or not storage.path(original.path).exists():
        return []
    written = []

    if photo.file("preview") is None and not ftype.browser_viewable:
        preview = make_preview(original.path, ftype)
        if preview:
            photo.files.append(preview.as_file("preview"))
            written.append(preview.saved.name)

    if photo.file("thumbnail") is None:
        source = _thumbnail_source(photo)
        thumbnail = make_thumbnail(source.path) if source else None
        if thumbnail:
            photo.files.append(thumbnail.as_file("thumbnail"))
            written.append(thumbnail.saved.name)
    return written


def _thumbnail_source(photo: Photo) -> PhotoFile | None:
    """What the thumbnail is made from. Pillow cannot decode RAW, so a RAW without an extracted preview has nothing."""
    original = photo.file("original")
    return photo.file("preview") or (None if original is None or original.is_raw else original)


def is_outdated(photo: Photo) -> bool:
    """Whether the photo's thumbnail is a JPEG, as they were until January 2027: too small, or larger than needed."""
    thumbnail = photo.file("thumbnail")
    return thumbnail is not None and thumbnail.format != "webp" and _thumbnail_source(photo) is not None


def renew_thumbnail(photo: Photo) -> str | None:
    """Make an outdated thumbnail again. Returns the name of the old file, to remove once the change is committed."""
    if not is_outdated(photo) or (made := make_thumbnail(_thumbnail_source(photo).path)) is None:
        return None
    thumbnail = photo.file("thumbnail")
    old = thumbnail.path
    thumbnail.path, thumbnail.size_bytes, thumbnail.sha256 = made.saved.name, made.saved.size, made.saved.sha256
    thumbnail.width, thumbnail.height = made.width, made.height
    thumbnail.format, thumbnail.mime_type = made.format, f"image/{made.format}"
    return old


def process(photo_id: int) -> None:
    """Background counterpart of `build`, in its own session. Skips photos deleted in the meantime."""
    with Session(engine) as db:
        photo = db.get(Photo, photo_id)
        if photo is None or photo.deleted_at is not None:
            return
        written = build(photo)
        try:
            db.commit()
        except Exception:
            db.rollback()
            for name in written:
                storage.remove(name)
            log.exception("photo %s: could not store derived files", photo_id)


def make_preview(original: str, ftype: filetypes.FileType) -> Derived | None:
    src = storage.path(original)
    if ftype.is_raw:
        temp = storage.temp_name()
        storage.path(temp).parent.mkdir(parents=True, exist_ok=True)
        try:
            if not exiftool.extract_preview(src, storage.path(temp)):
                log.info("%s: no embedded preview", original)
                return None
        except exiftool.ExifToolError as err:
            storage.remove(temp)
            log.warning("%s: preview extraction failed: %s", original, err)
            return None
        derived = stored_jpeg(storage.finalize(temp, ".jpg"))
        if derived.width is None:
            storage.remove(derived.saved.name)
            return None
        return derived
    return _picture(src, preview_size, "jpeg", quality=90)


def stored_jpeg(name: str) -> Derived:
    """A JPEG already in storage (a RAW's embedded preview, a pair's camera JPEG), measured and hashed."""
    size, sha256 = storage.digest(name)
    width, height = dimensions(storage.path(name))
    return Derived(storage.Saved(name, size, sha256), width, height)


def make_thumbnail(source: str) -> Derived | None:
    return _picture(storage.path(source), thumbnail_size, "webp", quality=80)


def preview_size(width: int, height: int) -> tuple[int, int]:
    return _shrunk(width, height, PREVIEW_MAX_PX / max(width, height))


def thumbnail_size(width: int, height: int) -> tuple[int, int]:
    """Of the middle part that tiles show."""
    width, height = min(width, round(height * THUMBNAIL_MAX_RATIO)), min(width, height)
    return _shrunk(width, height, THUMBNAIL_PX / height)


def _shrunk(width: int, height: int, scale: float) -> tuple[int, int]:
    """Never enlarged."""
    return (width, height) if scale >= 1 else (max(1, round(width * scale)), max(1, round(height * scale)))


def dimensions(path: Path) -> tuple[int | None, int | None]:
    try:
        with Image.open(path) as image:
            return image.size
    except Exception:  # each format's decoder raises errors of its own on a damaged file
        return None, None


def _picture(src: Path, size: Callable[[int, int], tuple[int, int]], fmt: str, quality: int) -> Derived | None:
    """A copy of `src`, upright, shrunk to what `size` says, flattened on white, with no metadata. Of a size with other
    proportions it fills all, cropped around the middle."""
    try:
        with Image.open(src) as image:
            # A JPEG can be decoded at a half, a quarter or an eighth of its size, much faster than whole. Twice what is
            # wanted keeps the result good; other formats ignore this.
            width, height = size(*image.size)
            image.draft(None, (2 * width, 2 * height))
            ImageOps.exif_transpose(image, in_place=True)  # not a second copy of a large picture
            if (wanted := size(*image.size)) != image.size:
                image = ImageOps.fit(image, wanted)
            if image.mode in ("RGBA", "LA", "PA") or (image.mode == "P" and "transparency" in image.info):
                rgba = image.convert("RGBA")
                image = Image.new("RGB", rgba.size, (255, 255, 255))
                image.paste(rgba, mask=rgba.getchannel("A"))
            elif image.mode != "RGB":
                image = image.convert("RGB")
            buf = io.BytesIO()
            image.info.clear()  # Pillow copies some of it, such as colour profiles, into a WebP
            image.save(buf, fmt, quality=quality)
            width, height = image.size
    except Exception as err:  # as in `dimensions`
        log.warning("%s: cannot derive %s: %s", src.name, fmt, err)
        return None
    buf.seek(0)
    return Derived(storage.save(buf, filetypes.TYPES[fmt].ext), width, height, fmt)
