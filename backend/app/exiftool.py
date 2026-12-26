"""Thin wrapper around the ExifTool command line.

Used for what Pillow cannot do: tell TIFF-based RAW formats apart, pull the embedded JPEG out of a RAW file,
and read metadata from every supported format (`app.exif` builds on `metadata`).

Starting ExifTool takes far longer than most of its answers, so one process (`-stay_open`) is started at the first
call and answers them all, one at a time. A call that fails halfway (timeout, crash) ends it; the next starts another.
"""

import atexit
import base64
import contextlib
import functools
import json
import logging
import math
import os
import re
import secrets
import selectors
import subprocess
import threading
import time
from pathlib import Path

from app.config import settings

TIMEOUT = 20
# Embedded JPEGs found in RAW files, best first. ThumbnailImage is tiny (~160 px) and only a last resort.
PREVIEW_TAGS = ("JpgFromRaw", "PreviewImage", "OtherImage", "ThumbnailImage")

# What the running process, which reads one argument per line, would drop or change: line breaks, an empty line, leading
# white space, a comment (`#`), white space around the `=` of an option.
UNSAFE_ARGUMENT = re.compile(r"\Z|[\s#]|-.*\s|.*[\r\n\0]", re.DOTALL)
# File names it would take for options (ExifTool also accepts U+2212, the minus sign).
DASHES = ("-", "\u2212")

log = logging.getLogger(__name__)
_lock = threading.RLock()
_process: subprocess.Popen | None = None


class ExifToolError(RuntimeError):
    pass


def version() -> str | None:
    """ExifTool version, or None when the binary is missing. Cached per configured path."""
    return _version(settings.exiftool_path)


@functools.cache
def _version(path: str) -> str | None:
    try:
        return _run("-ver").decode().strip()
    except ExifToolError as err:
        log.warning("ExifTool unavailable: %s", err)
        return None


def file_type(path: Path) -> dict:
    """`{"file_type": "NEF", "model": "NIKON D40"}`.

    ExifTool trusts the extension of TIFF-based files (a TIFF named `.nef` is reported as NEF), so call this on
    a path without extension to get an answer based on content alone. `model` is the camera model, if any.
    """
    args = ("-j", "-n", "-FileType", "-Model", "--", str(path))
    (row,) = json.loads(_run(*args))
    return {
        "file_type": row.get("FileType"),
        "model": str(row["Model"]) if row.get("Model") is not None else None,
    }


def extract_preview(src: Path, dest: Path) -> bool:
    """Write the largest embedded JPEG of `src` to `dest`, keeping only its orientation as metadata.

    Returns False (and writes nothing) when the file embeds no JPEG.
    """
    (row,) = json.loads(_run("-j", "-b", *(f"-{tag}" for tag in PREVIEW_TAGS), "--", str(src)))
    candidates = [row[tag] for tag in PREVIEW_TAGS if isinstance(row.get(tag), str) and row[tag].startswith("base64:")]
    if not candidates:
        return False
    data = base64.b64decode(max(candidates, key=len)[len("base64:") :])
    dest.write_bytes(data)
    # Embedded previews often carry a full EXIF copy, GPS included; drop it all, then copy the orientation back.
    _run("-all=", "-tagsfromfile", str(src), "-Orientation", "-overwrite_original", "--", str(dest))
    return True


def strip_metadata(path: Path) -> None:
    """Drop every tag of a JPEG in place, then copy its orientation back, as `extract_preview` does for embedded
    previews: a camera JPEG served as a preview must not carry the GPS position or serial numbers."""
    _run("-all=", "-tagsfromfile", "@", "-Orientation", "-overwrite_original", "--", str(path))


def metadata(path: Path) -> dict:
    """All tags with group-1 prefixes (`EXIF:DateTimeOriginal`, `GPS:GPSLatitude`), numeric values unconverted."""
    (row,) = json.loads(_run("-j", "-n", "-G1", "--", str(path)), parse_float=_finite)
    row.pop("SourceFile", None)
    return {key: _without_nul(value) for key, value in row.items()}


def _finite(text: str) -> float | str:
    """A text such as "1e999" comes as a number, but is infinite as one, which JSON can't hold: it stays a text."""
    number = float(text)
    return number if math.isfinite(number) else text


def _without_nul(value):
    """PostgreSQL rejects NUL characters inside jsonb strings; a tag with several values is a list."""
    if isinstance(value, list):
        return [_without_nul(item) for item in value]
    return value.replace("\x00", "") if isinstance(value, str) else value


def stop() -> None:
    """End the running process, if any, once its current call is done. The next call starts another."""
    global _process
    with _lock:
        if _process:
            with _process:  # closes the pipes and waits, so no zombie stays behind
                _process.kill()
            _process = None


# For the CLI. The server calls `stop` itself: uvicorn ends by signal, which skips atexit. If Python is killed, ExifTool
# sees its input close and exits.
atexit.register(stop)


def _run(*args: str) -> bytes:
    cmd = [settings.exiftool_path, *args]
    options, files = (args[: args.index("--")], args[args.index("--") + 1 :]) if "--" in args else (args, ())
    try:
        if any(map(UNSAFE_ARGUMENT.match, args)) or any(name.startswith(DASHES) for name in files):
            result = subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, timeout=TIMEOUT, check=False)
        else:
            # Without the `--`: after it, the running process would take `-execute` for a file name and wait forever.
            result = _ask(*options, *files)
    except FileNotFoundError:
        raise ExifToolError(f"{settings.exiftool_path!r} not found") from None
    except subprocess.TimeoutExpired:
        raise ExifToolError(f"timed out after {TIMEOUT}s: {' '.join(cmd)}") from None
    if result.returncode != 0:
        raise ExifToolError(result.stderr.decode(errors="replace").strip() or f"exit code {result.returncode}")
    return result.stdout


def _ask(*args: str) -> subprocess.CompletedProcess:
    """`subprocess.run` for the running process, started here if there is none. One call at a time."""
    global _process
    with _lock:
        path = settings.exiftool_path
        if _process and (_process.args[0] != path or _process.poll() is not None):
            stop()
        try:
            if not _process:
                cmd = [path, "-stay_open", "True", "-@", "-"]
                pipe = subprocess.PIPE
                _process = subprocess.Popen(cmd, stdin=pipe, stdout=pipe, stderr=pipe, bufsize=0)
            return _exchange(_process, args)
        except BaseException:
            stop()  # the rest of this answer must not reach the next call
            raise


def _exchange(process: subprocess.Popen, args: tuple[str, ...]) -> subprocess.CompletedProcess:
    # Both outputs end with a marker no file can contain, being random; the exit code comes before it on stderr.
    number = secrets.randbelow(10**18)
    end = f"{{ready{number}}}\n".encode()
    lines = ("-echo4", f"status ${{status}}{{ready{number}}}", *args, f"-execute{number}", "")
    deadline = time.monotonic() + TIMEOUT
    with contextlib.suppress(BrokenPipeError):  # it just died: reading says so, and why
        process.stdin.write(os.fsencode("\n".join(lines)))
    out, err = bytearray(), bytearray()
    with selectors.DefaultSelector() as pipes:
        pipes.register(process.stdout, selectors.EVENT_READ, out)
        pipes.register(process.stderr, selectors.EVENT_READ, err)
        while not (out.endswith(end) and err.endswith(end)):
            if not pipes.get_map():
                raise ExifToolError(err.decode(errors="replace").strip() or "ended unexpectedly")
            ready = pipes.select(deadline - time.monotonic())
            if not ready:
                raise subprocess.TimeoutExpired(process.args, TIMEOUT)
            for key, _ in ready:
                chunk = os.read(key.fd, 65536)
                key.data.extend(chunk)
                if not chunk:
                    pipes.unregister(key.fileobj)
    message, _, status = err.removesuffix(end).rpartition(b"status ")
    return subprocess.CompletedProcess(args, int(status), bytes(out.removesuffix(end)), bytes(message))
