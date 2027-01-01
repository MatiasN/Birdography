"""Storing an upload: the checks on the file, its metadata and species, the companion JPEG of a RAW, and the clean-up
when something fails. Shared by the upload endpoint and the dev seeder."""

import logging
from dataclasses import dataclass
from typing import BinaryIO

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import derivatives, exif, exiftool, filetypes, keywords, places, storage
from app.config import settings
from app.models import Photo, PhotoFile, PhotoSpecies, User
from app.species import from_keywords
from app.storage import MB

log = logging.getLogger(__name__)
DUPLICATE = "This file has already been uploaded"


class Rejected(Exception):
    """An upload refused before anything was stored; `status` is the HTTP status the API answers with."""

    def __init__(self, status: int, detail: str, photo_id: int | None = None):
        super().__init__(detail)
        self.status = status
        self.detail = detail
        self.photo_id = photo_id  # a duplicate: the user's own photo with this file, if there is one to show


def _duplicate(db: Session, user: User, sha256: str) -> Rejected:
    """The 409 for a file stored already. Hashes are unique across all users, so the copy found may be someone
    else's or in the trash; only the user's own, visible photo is pointed at."""
    owned = db.scalar(
        select(Photo.id)
        .join(PhotoFile)
        .where(PhotoFile.sha256 == sha256, PhotoFile.kind == "original")
        .where(Photo.owner_id == user.id, Photo.deleted_at.is_(None))
    )
    return Rejected(409, DUPLICATE, owned)


@dataclass
class Ingested:
    photo: Photo
    inline: bool  # the preview and thumbnail were made already; otherwise the caller runs `derivatives.process`


def ingest(
    db: Session,
    user: User,
    stream: BinaryIO,
    filename: str | None,
    species: list[PhotoSpecies] | None = None,
    companion: BinaryIO | None = None,
    companion_name: str | None = None,
    position: exif.Position | None = None,
    place_name: str | None = None,
) -> Ingested:
    """Store one photo for `user` and commit it; shared by the upload endpoint and the dev seeder.

    Raises `Rejected` for content that is not accepted. With a `companion` (the camera JPEG of a RAW+JPEG pair),
    the main file must be RAW and the companion a JPEG; it is stored as the preview after its metadata is dropped.
    Without `species`, the photo gets those its keywords name. A `position` is where the user says it was taken: it
    replaces the camera's GPS, and the place there takes `place_name` if it has none.
    """
    try:
        temp = storage.save_temp(stream, max_bytes=settings.max_raw_upload_mb * MB)
    except storage.TooLarge:
        raise Rejected(413, f"Files are limited to {settings.max_raw_upload_mb} MB") from None
    try:
        if temp.size == 0:
            raise Rejected(400, "Empty file")
        ftype = filetypes.detect(storage.path(temp.name))
        if ftype is None:
            raise Rejected(415, "Unsupported file type")
        limit_mb = settings.max_raw_upload_mb if ftype.is_raw else settings.max_upload_mb
        if temp.size > limit_mb * MB:
            raise Rejected(413, f"{ftype.format.upper()} files are limited to {limit_mb} MB")
        if db.scalar(select(PhotoFile.id).where(PhotoFile.sha256 == temp.sha256, PhotoFile.kind == "original")):
            raise _duplicate(db, user, temp.sha256)
        partner = _check_companion(companion, ftype) if companion else None
    except Rejected:
        storage.remove(temp.name)
        raise

    name = storage.finalize(temp.name, ftype.ext)
    written = [name]
    try:
        try:
            meta = exif.read(storage.path(name), position)
        except exiftool.ExifToolError as err:
            # The photo is still worth keeping; `python -m app.cli reread-metadata` fills the gap later.
            log.warning("%s: metadata not read (%s)", name, err)
            meta = exif.empty()
        if ftype.is_raw:  # Pillow cannot open RAW; the camera's tags say how large the image is
            width, height = exif.raw_dimensions(meta["exif"])
        else:
            width, height = derivatives.dimensions(storage.path(name))
        files = [
            PhotoFile(
                kind="original",
                path=name,
                original_filename=_display_name(filename),
                mime_type=ftype.mime_type,
                format=ftype.format,
                is_raw=ftype.is_raw,
                size_bytes=temp.size,
                sha256=temp.sha256,
                width=width,
                height=height,
            )
        ]
        if partner:
            preview = _store_companion(partner, companion_name, meta["exif"])
            written.append(preview.path)
            files.append(preview)

        links = species or from_keywords(db, keywords.read(meta["exif"]))
        photo = Photo(owner_id=user.id, files=files, species_links=links)
        exif.apply(photo, meta)
        if position:
            exif.set_point(photo, *position, manual=True)
        db.add(photo)
        inline = temp.size <= settings.background_derivatives_mb * MB
        if inline:
            written += derivatives.build(photo)
        db.flush()
        places.assign(db, photo, *(position or (meta["lat"], meta["lon"])), place_name)
        db.commit()
    except IntegrityError:
        db.rollback()
        _remove_all(written)
        raise _duplicate(db, user, temp.sha256) from None
    except BaseException:
        db.rollback()
        _remove_all(written)
        raise
    db.refresh(photo)
    return Ingested(photo, inline)


def _check_companion(companion: BinaryIO, main: filetypes.FileType) -> storage.Saved:
    """Save the companion JPEG to a temp file and check it; `Rejected` (with the temp removed) when it won't do."""
    if not main.is_raw:
        raise Rejected(400, "Only a RAW file takes a companion JPEG")
    try:
        temp = storage.save_temp(companion, max_bytes=settings.max_upload_mb * MB)
    except storage.TooLarge:
        raise Rejected(413, f"The companion JPEG is limited to {settings.max_upload_mb} MB") from None
    ftype = filetypes.detect(storage.path(temp.name)) if temp.size else None
    if ftype is None or ftype.format != "jpeg":
        storage.remove(temp.name)
        raise Rejected(415, "The companion must be a JPEG")
    return temp


def _store_companion(temp: storage.Saved, filename: str | None, raw_tags: dict) -> PhotoFile:
    """Keep the camera JPEG as the preview, without its metadata. A JPEG that may not be the same shot is logged:
    the Upload tab has already shown that and let the user keep the pair or separate it."""
    name = storage.finalize(temp.name, ".jpg")
    path = storage.path(name)
    try:
        if warning := exif.pair_warning(raw_tags, exif.read(path)["exif"]):
            log.warning("%s (%s): %s", name, filename, warning)
        exiftool.strip_metadata(path)
    except exiftool.ExifToolError as err:
        # The pair is still worth keeping; the RAW holds the metadata that matters.
        log.warning("%s: companion metadata not read or stripped (%s)", name, err)
    preview = derivatives.stored_jpeg(name).as_file("preview")
    preview.original_filename = _display_name(filename)
    return preview


def _display_name(filename: str | None) -> str | None:
    """The client's file name as stored for display: at most 255 characters, None when there is none."""
    return (filename or "")[:255] or None


def _remove_all(names: list[str]) -> None:
    for name in names:
        storage.remove(name)
