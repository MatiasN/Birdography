import os
import re
import shutil
import subprocess
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import exiftool
from app.config import settings
from app.main import app
from tests.conftest import RAW_SAMPLES, make_jpeg

pytestmark = pytest.mark.exiftool


def write_tiff(path, make=None):
    exif = Image.Exif()
    if make:
        exif[0x010F] = make
    Image.new("RGB", (16, 16), (10, 120, 10)).save(path, "TIFF", exif=exif)


def test_version(anon):
    assert re.fullmatch(r"\d+\.\d+", exiftool.version())
    assert anon.get("/health").json()["exiftool"] == exiftool.version()


def test_file_type_by_content(tmp_path):
    jpeg = tmp_path / "upload"
    jpeg.write_bytes(make_jpeg())
    assert exiftool.file_type(jpeg) == {
        "file_type": "JPEG",
        "model": None,
    }

    tiff = tmp_path / "upload2"
    write_tiff(tiff, make="NIKON CORPORATION")
    assert exiftool.file_type(tiff) == {
        "file_type": "TIFF",
        "model": None,
    }


def test_file_type_trusts_extension_of_tiff_based_files(tmp_path):
    """Why detection runs on an extension-less temp file: a plain TIFF named .nef is reported as NEF."""
    renamed = tmp_path / "plain.nef"
    write_tiff(renamed)
    assert exiftool.file_type(renamed)["file_type"] == "NEF"


def test_extract_preview_without_embedded_image(tmp_path):
    src, dest = tmp_path / "plain.jpg", tmp_path / "preview.jpg"
    src.write_bytes(make_jpeg())
    assert exiftool.extract_preview(src, dest) is False
    assert not dest.exists()


def test_extract_preview_strips_metadata_but_keeps_orientation(tmp_path):
    """Pillow cannot write embedded previews, so ExifTool plants a ThumbnailImage (last in the fallback chain)."""
    src, dest, embedded = tmp_path / "raw.jpg", tmp_path / "preview.jpg", tmp_path / "embedded.jpg"
    src.write_bytes(make_jpeg(lat=38.5, lon=-9.25))
    embedded.write_bytes(make_jpeg(camera="Embedded"))
    exiftool._run(f"-ThumbnailImage<={embedded}", "-Orientation#=6", "-overwrite_original", "--", str(src))

    assert exiftool.extract_preview(src, dest) is True
    assert dest.read_bytes() == embedded.read_bytes() or dest.read_bytes()[:3] == b"\xff\xd8\xff"
    tags = exiftool.metadata(dest)
    assert tags["IFD0:Orientation"] == 6
    assert not any(k.startswith("GPS:") for k in tags)
    assert "IFD0:Make" not in tags and "IFD0:Model" not in tags


def test_metadata_groups_and_numeric_values(tmp_path):
    src = tmp_path / "meta.jpg"
    src.write_bytes(make_jpeg(camera="Canon EOS R5", taken_at="2026:05:14 07:32:10", lat=38.5, lon=-9.25))
    tags = exiftool.metadata(src)
    assert "SourceFile" not in tags
    assert tags["ExifIFD:DateTimeOriginal"] == "2026:05:14 07:32:10"
    assert tags["GPS:GPSLatitude"] == pytest.approx(38.5)
    assert tags["GPS:GPSLongitude"] == pytest.approx(9.25)  # unsigned with -n; the ref is a separate tag
    assert tags["GPS:GPSLongitudeRef"] == "W"


def test_an_infinite_number_stays_a_text(tmp_path):
    file = tmp_path / "upload"
    file.write_bytes(make_jpeg(camera="1e999"))
    assert exiftool.metadata(file)["IFD0:Model"] == "1e999"
    file.write_bytes(make_jpeg(camera="1.5"))
    assert exiftool.metadata(file)["IFD0:Model"] == 1.5


def test_failures_become_exiftool_errors(monkeypatch, tmp_path):
    with pytest.raises(exiftool.ExifToolError, match="File not found"):
        exiftool.file_type(tmp_path / "does-not-exist")

    monkeypatch.setattr(exiftool, "TIMEOUT", 1e-6)
    with pytest.raises(exiftool.ExifToolError, match="timed out"):
        exiftool.metadata(tmp_path / "irrelevant")


def test_missing_binary(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "exiftool_path", str(tmp_path / "nope"))
    assert exiftool.version() is None
    with pytest.raises(exiftool.ExifToolError, match="not found"):
        exiftool.file_type(tmp_path / "x")


def test_binary_is_found_where_the_skip_hook_looks():
    assert shutil.which(settings.exiftool_path)


def running() -> int:
    """Pid of the running ExifTool, started if needed."""
    exiftool._run("-ver")
    return exiftool._process.pid


def alone(*args) -> bytes:
    """What a process started for one call answers."""
    return subprocess.run([settings.exiftool_path, *args], capture_output=True, check=True).stdout


def is_gone(pid: int) -> bool:
    """Ended and waited for: a zombie still takes signals."""
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return True
    return False


def fake_exiftool(monkeypatch, path, script: str) -> None:
    path.write_text(f"#!/bin/sh\n{script}\n")
    path.chmod(0o755)
    monkeypatch.setattr(settings, "exiftool_path", str(path))


def test_one_process_answers_every_call_and_keeps_threads_apart(tmp_path):
    pid = running()
    photos = {tmp_path / f"{n}.jpg": f"Camera {n}" for n in range(40)}
    for path, camera in photos.items():
        path.write_bytes(make_jpeg(camera=camera))
    with ThreadPoolExecutor(8) as pool:
        found = pool.map(lambda path: exiftool.file_type(path)["model"], photos)
        assert list(found) == list(photos.values())
    assert running() == pid


def test_errors_belong_to_their_own_call(tmp_path):
    pid = running()
    good, broken = tmp_path / "good.jpg", tmp_path / "broken.jpg"
    good.write_bytes(make_jpeg(camera="Good"))
    broken.write_bytes(b"not a picture")
    for _ in range(2):
        with pytest.raises(exiftool.ExifToolError, match=r"^Error: File not found - .*missing\.jpg$"):
            exiftool.metadata(tmp_path / "missing.jpg")
        with pytest.raises(exiftool.ExifToolError, match="Error: .*broken.jpg"):
            exiftool.strip_metadata(broken)
        assert exiftool.file_type(good)["model"] == "Good"
    assert running() == pid


def test_binary_answers_arrive_whole(tmp_path):
    raw = str(RAW_SAMPLES["cr3"].path)
    answer = exiftool._run("-b", "-JpgFromRaw", "--", raw)
    assert len(answer) > 1_000_000 and answer == alone("-b", "-JpgFromRaw", "--", raw)

    # A file can't end an answer early by holding the end marker, whose number is random.
    photo, comment = tmp_path / "photo.jpg", tmp_path / "comment"
    photo.write_bytes(make_jpeg())
    comment.write_bytes(b"\x00\xff{ready}\n{ready1}\nstatus 1{ready1}\n")
    exiftool._run(f"-Comment<={comment}", "-overwrite_original", "--", str(photo))
    assert exiftool._run("-b", "-Comment", "--", str(photo)) == comment.read_bytes()


@pytest.mark.parametrize(
    "name",
    ["a  b = c.jpg", "\u00e9 $x @y \u6f22.jpg", "50% {a}.jpg", " a.jpg", "#a.jpg", "a\n-execute\n$b.jpg", "a\r", "a "]
    + ["-ver", "-execute", "-stay_open", "-all= .jpg", "\u2212ver", os.fsdecode(b"\xe9.jpg")],
)
def test_file_names_are_only_ever_file_names(tmp_path, monkeypatch, name):
    monkeypatch.chdir(tmp_path)
    exiftool.stop()  # the next process starts in tmp_path, so a name can come without a directory
    photo = tmp_path / name
    photo.write_bytes(make_jpeg(camera="Named"))
    before = photo.read_bytes()
    for path in (Path(name), photo):
        assert exiftool.file_type(path) == {"file_type": "JPEG", "model": "Named"}
        assert exiftool.extract_preview(path, tmp_path / "preview") is False
    assert photo.read_bytes() == before
    # As `extract_preview` does with a RAW: the name is the value of an option too.
    copy = tmp_path / "copy.jpg"
    copy.write_bytes(make_jpeg())
    exiftool._run("-tagsfromfile", name, "-Model", "-overwrite_original", "--", str(copy))
    assert exiftool.metadata(copy)["IFD0:Model"] == "Named"
    exiftool.stop()


def test_standard_input_is_empty():
    with pytest.raises(exiftool.ExifToolError):
        exiftool._run("-j", "--", "-")


def test_a_hung_call_ends_and_the_next_one_works(monkeypatch, tmp_path):
    pid = running()
    pipe, photo = tmp_path / "pipe", tmp_path / "photo.jpg"
    os.mkfifo(pipe)  # opening it waits for a writer that never comes
    photo.write_bytes(make_jpeg(camera="Next"))
    with monkeypatch.context() as patch:
        patch.setattr(exiftool, "TIMEOUT", 0.3)
        with pytest.raises(exiftool.ExifToolError, match=r"timed out after 0\.3s: exiftool .*pipe"):
            exiftool.metadata(pipe)
    assert is_gone(pid)
    assert exiftool.file_type(photo)["model"] == "Next"


def test_a_process_that_dies_is_replaced(tmp_path):
    first = running()
    exiftool._process.kill()
    exiftool._process.wait()
    second = running()
    assert second != first

    os.mkfifo(tmp_path / "pipe")
    killer = threading.Timer(0.3, exiftool._process.kill)
    killer.start()
    with pytest.raises(exiftool.ExifToolError, match="ended unexpectedly"):
        exiftool.metadata(tmp_path / "pipe")
    assert is_gone(second)
    assert running() != second


def test_a_binary_that_cannot_run_says_why(monkeypatch, tmp_path):
    fake_exiftool(monkeypatch, tmp_path / "broken", "echo no Perl here >&2; exit 0")
    with pytest.raises(exiftool.ExifToolError, match="^no Perl here$"):
        exiftool.file_type(tmp_path / "x")


def test_a_failure_without_a_message_gives_the_exit_code(monkeypatch, tmp_path):
    fake_exiftool(monkeypatch, tmp_path / "silent", "exit 3")
    with pytest.raises(exiftool.ExifToolError, match="^exit code 3$"):
        exiftool.file_type(tmp_path / "line\nbreak")


def test_another_path_starts_another_process(monkeypatch, tmp_path):
    first = running()
    fake_exiftool(monkeypatch, tmp_path / "other", f'exec {shutil.which("exiftool")} "$@"')
    second = running()
    assert second != first and is_gone(first)
    assert running() == second


def test_the_process_ends_with_the_server():
    with TestClient(app):
        pid = running()
    assert is_gone(pid)
    exiftool.stop()  # nothing left to end


def test_the_process_ends_with_a_command():
    script = "from app import exiftool; exiftool._run('-ver'); print(exiftool._process.pid)"
    done = subprocess.run([sys.executable, "-c", script], capture_output=True, check=True, timeout=30)
    assert is_gone(int(done.stdout))
