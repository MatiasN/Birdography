"""Unit tests for the derivative pipeline's edge cases; the happy paths are covered through the upload API."""

import io
import logging

import pytest
from PIL import Image, ImageCms, JpegImagePlugin
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import derivatives, exiftool, filetypes, storage
from app.cli import backfill_derivatives
from app.db import engine
from app.models import Photo, PhotoFile
from tests.conftest import make_image, make_jpeg, stored

NEF = filetypes.TYPES["nef"]


def upload(client, data, name="x.bin"):
    return client.post("/photos", files={"file": (name, data, "application/octet-stream")}).json()


def drop_thumbnail(photo_id: int) -> None:
    with Session(engine) as db:
        thumbnail = db.scalar(select(PhotoFile).where(PhotoFile.photo_id == photo_id, PhotoFile.kind == "thumbnail"))
        storage.remove(thumbnail.path)
        db.delete(thumbnail)
        db.commit()


def test_build_skips_photos_it_cannot_work_on(client):
    gone = upload(client, make_jpeg())
    unknown = upload(client, make_jpeg())
    drop_thumbnail(gone["id"])
    drop_thumbnail(unknown["id"])
    with Session(engine) as db:
        photo = db.get(Photo, gone["id"])
        storage.remove(photo.file("original").path)
        db.get(Photo, unknown["id"]).file("original").format = "xyz"
        db.commit()
        assert derivatives.build(db.get(Photo, gone["id"])) == []
        assert derivatives.build(db.get(Photo, unknown["id"])) == []
        assert derivatives.build(Photo(owner_id=1)) == []  # no original at all


def test_process_removes_files_when_the_commit_fails(client, monkeypatch, caplog):
    photo = upload(client, make_jpeg())
    drop_thumbnail(photo["id"])
    original_path = photo["files"][0]["url"]  # not the storage path; fetched below

    def broken_build(p: Photo) -> list[str]:
        junk = storage.save(io.BytesIO(b"junk"), ".jpg")
        # Same storage path as the original: violates uq_photo_files_path at commit time.
        p.files.append(
            PhotoFile(
                kind="thumbnail",
                path=p.file("original").path,
                mime_type="image/jpeg",
                format="jpeg",
                is_raw=False,
                size_bytes=4,
                sha256="x",
            )
        )
        return [junk.name]

    monkeypatch.setattr(derivatives, "build", broken_build)
    with caplog.at_level(logging.ERROR):
        derivatives.process(photo["id"])
    assert "could not store derived files" in caplog.text
    assert len(stored()) == 1  # the junk file is gone, the original stays
    assert client.get(original_path).status_code == 200


def test_raw_preview_success_path(tmp_path, monkeypatch):
    raw = storage.save(io.BytesIO(b"pretend this is a NEF"), ".nef")

    def fake_extract(src, dest):
        dest.write_bytes(make_jpeg())
        return True

    monkeypatch.setattr(exiftool, "extract_preview", fake_extract)
    derived = derivatives.make_preview(raw.name, NEF)
    assert (derived.width, derived.height) == (8, 8)
    assert derived.saved.name.endswith(".jpg")
    assert storage.digest(derived.saved.name) == (derived.saved.size, derived.saved.sha256)
    assert derived.as_file("preview").kind == "preview"
    assert sorted(stored()) == sorted([raw.name, derived.saved.name])


def test_raw_preview_that_is_not_an_image_is_discarded(monkeypatch):
    raw = storage.save(io.BytesIO(b"pretend this is a NEF"), ".nef")

    def fake_extract(src, dest):
        dest.write_bytes(b"not a jpeg")
        return True

    monkeypatch.setattr(exiftool, "extract_preview", fake_extract)
    assert derivatives.make_preview(raw.name, NEF) is None
    assert stored() == [raw.name]


def test_raw_preview_extraction_error_is_logged(monkeypatch, caplog):
    raw = storage.save(io.BytesIO(b"pretend this is a NEF"), ".nef")

    def failing_extract(src, dest):
        dest.write_bytes(b"partial")
        raise exiftool.ExifToolError("boom")

    monkeypatch.setattr(exiftool, "extract_preview", failing_extract)
    assert derivatives.make_preview(raw.name, NEF) is None
    assert "preview extraction failed: boom" in caplog.text
    assert stored() == [raw.name]


@pytest.mark.parametrize(
    ("original", "thumbnail"),
    [
        ((3000, 2000), (853, 640)),  # cropped to 4:3
        ((4000, 3000), (853, 640)),
        ((1200, 1000), (768, 640)),  # between square and 4:3: whole
        ((1519, 2701), (640, 640)),  # upright: cropped to a square
        ((9000, 1000), (853, 640)),  # a panorama
        ((500, 300), (400, 300)),  # never enlarged
        ((20_000, 1), (1, 1)),
    ],
)
def test_thumbnails_fill_a_tile(original, thumbnail):
    assert derivatives.thumbnail_size(*original) == thumbnail


def age_thumbnail(photo_id: int) -> str:
    """As they were until January 2027: a JPEG of the whole photo. Returns the name of its file."""
    small = storage.save(io.BytesIO(make_image("JPEG", size=(225, 400))), ".jpg")
    with Session(engine) as db:
        thumbnail = db.get(Photo, photo_id).file("thumbnail")
        storage.remove(thumbnail.path)
        thumbnail.path, thumbnail.size_bytes, thumbnail.sha256 = small.name, small.size, small.sha256
        thumbnail.width, thumbnail.height = 225, 400
        thumbnail.format, thumbnail.mime_type = "jpeg", "image/jpeg"
        db.commit()
    return small.name


def test_an_old_thumbnail_is_made_again(client):
    photo = upload(client, make_image("JPEG", size=(900, 1600)))
    old = age_thumbnail(photo["id"])
    address = f"/photos/{photo['id']}/file?kind=thumbnail&v=3"
    assert client.get(address).headers["cache-control"] == "private, no-cache"  # so that the new one shows up
    with Session(engine) as db:
        assert backfill_derivatives(db) == 1
        assert backfill_derivatives(db) == 0
    served = client.get(address)
    assert "immutable" in served.headers["cache-control"]
    assert served.headers["content-type"] == "image/webp"
    with Image.open(io.BytesIO(served.content)) as image:
        assert (image.format, image.size) == ("WEBP", (640, 640))
    (thumbnail,) = (f for f in client.get(f"/photos/{photo['id']}").json()["files"] if f["kind"] == "thumbnail")
    assert (thumbnail["width"], thumbnail["height"], thumbnail["size_bytes"]) == (640, 640, len(served.content))
    assert thumbnail["format"] == "webp"
    assert old not in stored() and len(stored()) == 2


def test_an_old_thumbnail_stays_when_its_photo_cannot_be_read(client):
    photo = upload(client, make_image("JPEG", size=(900, 1600)))
    old = age_thumbnail(photo["id"])
    with Session(engine) as db:
        storage.remove(db.get(Photo, photo["id"]).file("original").path)
        assert backfill_derivatives(db) == 0
    assert stored() == [old]


def test_an_old_thumbnail_with_nothing_to_make_it_from_is_left_alone(client):
    photo = upload(client, make_image("JPEG", size=(900, 1600)))
    age_thumbnail(photo["id"])
    with Session(engine) as db:
        row = db.get(Photo, photo["id"])
        assert derivatives.is_outdated(row)
        row.file("original").is_raw = True  # and no preview
        assert not derivatives.is_outdated(row)


@pytest.mark.parametrize("size", [(300, 900), (900, 300)])
def test_a_thumbnail_shows_the_middle_of_the_photo(size):
    image = Image.new("RGB", size, "blue")
    image.paste("red", (size[0] // 2 - 150, size[1] // 2 - 150, size[0] // 2 + 150, size[1] // 2 + 150))
    buf = io.BytesIO()
    image.save(buf, "PNG")
    derived = derivatives.make_thumbnail(storage.save(io.BytesIO(buf.getvalue()), ".png").name)
    with Image.open(storage.path(derived.saved.name)) as made:
        width, height = made.size
        for x, y in ((width // 2, 10), (width // 2, height - 10), (width // 2 - 140, 150), (width // 2 + 140, 150)):
            red, _, blue = made.getpixel((x, y))
            assert red > 200 > blue


def test_a_thumbnail_carries_nothing_over_from_the_photo():
    """Pillow puts a colour profile into a WebP by itself; XMP could hold a position."""
    image = Image.new("RGB", (900, 900))
    exif = Image.Exif()
    exif[0x010F] = "Camera"
    buf = io.BytesIO()
    profile = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
    image.save(buf, "WEBP", exif=exif, xmp=b"<x:xmpmeta/>", icc_profile=profile)
    derived = derivatives.make_thumbnail(storage.save(io.BytesIO(buf.getvalue()), ".webp").name)
    with Image.open(storage.path(derived.saved.name)) as made:
        assert not {"exif", "xmp", "icc_profile"} & made.info.keys()


def test_dimensions_of_a_non_image(tmp_path):
    file = tmp_path / "x.jpg"
    file.write_bytes(b"nope")
    assert derivatives.dimensions(file) == (None, None)


def test_a_decoder_may_fail_in_any_way(client, monkeypatch, caplog):
    """Decoders raise SyntaxError, TypeError, struct.error and others on damaged files; the upload is kept."""

    def damaged(*_):
        raise SyntaxError("broken PNG file")

    data = make_jpeg()
    monkeypatch.setattr(Image, "open", damaged)
    (file,) = upload(client, data)["files"]
    assert (file["kind"], file["width"], file["height"]) == ("original", None, None)
    assert "cannot derive webp: broken PNG file" in caplog.text


def test_a_picture_too_large_to_decode_is_kept_without_a_thumbnail(client, monkeypatch):
    assert 2 * Image.MAX_IMAGE_PIXELS == 200_000_000  # Pillow refuses from twice its limit on
    monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", 100)
    small, large = (upload(client, make_image("PNG", size=(20, height))) for height in (10, 11))
    assert [file["kind"] for file in small["files"]] == ["original", "thumbnail"]
    assert [file["kind"] for file in large["files"]] == ["original"]


def test_grayscale_source_becomes_rgb_thumbnail(client):
    photo = upload(client, make_image("JPEG", mode="L"))
    thumbnail = client.get(f"/photos/{photo['id']}/file", params={"kind": "thumbnail"})
    with Image.open(io.BytesIO(thumbnail.content)) as image:
        assert image.mode == "RGB"


def test_undecodable_source_yields_no_thumbnail(client, caplog):
    """A PNG signature on garbage passes detection; Pillow then fails, and the upload still succeeds."""
    photo = upload(client, b"\x89PNG\r\n\x1a\n" + b"garbage" * 4)
    assert [f["kind"] for f in photo["files"]] == ["original"]
    assert photo["files"][0]["width"] is None
    assert "cannot derive webp" in caplog.text


def turned(fmt: str, size=(1600, 1200)) -> bytes:
    """A picture stored on its side (EXIF orientation 6): upright, it is tall and its top is red."""
    image = Image.new("RGB", size, "blue")
    image.paste("red", (0, 0, size[0] // 2, size[1]))  # the left half as stored
    exif = Image.Exif()
    exif[0x0112] = 6
    buf = io.BytesIO()
    image.save(buf, fmt, exif=exif)
    return buf.getvalue()


# Not HEIF: its rotation is in the container, where the decoder applies it, and the EXIF tag is to be ignored.
@pytest.mark.parametrize("fmt", ["JPEG", "PNG", "WEBP", "TIFF"])
def test_a_thumbnail_of_a_large_photo_is_upright(fmt):
    source = storage.save(io.BytesIO(turned(fmt)), ".bin")
    derived = derivatives.make_thumbnail(source.name)
    assert (derived.width, derived.height) == (640, 640)
    with Image.open(storage.path(derived.saved.name)) as image:
        assert image.size == (640, 640) and 0x0112 not in image.getexif()
        top, bottom = image.getpixel((320, 100)), image.getpixel((320, 540))
    assert top[0] > 200 > top[2] and bottom[2] > 200 > bottom[0]


def test_a_large_jpeg_is_decoded_at_a_reduced_size(monkeypatch):
    decoded = []
    load = JpegImagePlugin.JpegImageFile.load

    def spy(self):
        decoded.append(self.size)
        return load(self)

    monkeypatch.setattr(JpegImagePlugin.JpegImageFile, "load", spy)
    source = storage.save(io.BytesIO(turned("JPEG", (6400, 4800))), ".jpg")
    derivatives.make_thumbnail(source.name)
    assert decoded[0] == (3200, 2400)
