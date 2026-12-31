import logging
import os
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import DataError

from app import auth, checklists, exiftool, locations, near, photos, species, stats
from app.config import settings
from app.db import DB

log = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    check_upload_dir()
    if exiftool.version() is None:
        msg = "ExifTool not found (EXIFTOOL_PATH=%r); uploads get no metadata, RAW no preview"
        log.warning(msg, settings.exiftool_path)
    yield
    exiftool.stop()


def check_upload_dir() -> None:
    """Fail at startup, not on the first upload, when the photo directory can't be written (owned by root, as a
    folder Docker creates for a mount is, when the image runs without its entrypoint's fix-permissions)."""
    root = Path(settings.upload_dir)
    try:
        root.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryFile(dir=root):
            pass
    except OSError as err:
        uid, gid = os.getuid(), os.getgid()
        raise RuntimeError(
            f"UPLOAD_DIR {root} is not writable by uid {uid} ({err.strerror}); on the host, run "
            f"`sudo chown -R {uid}:{gid}` on the directory mounted there"
        ) from None


app = FastAPI(title="Birdography", lifespan=lifespan)
app.include_router(auth.router)
for module in (photos, species, locations, near, checklists, stats):
    app.include_router(module.router, dependencies=[Depends(auth.get_current_user)])


@app.exception_handler(DataError)
def refused_value(request: Request, err: DataError):
    """A value the models let through and PostgreSQL doesn't: a NUL character, or a number too large for its column."""
    log.warning("%s %r: PostgreSQL refused a value: %s", request.method, request.url.path, err.orig)
    return JSONResponse({"detail": "The request has a value that can't be stored or searched for"}, status_code=422)


@app.get("/health")
def health(db: DB):
    postgis = db.scalar(text("SELECT postgis_version()"))
    return {
        "status": "ok",
        "postgis": postgis,
        "exiftool": exiftool.version(),
        "limits": {"upload_mb": settings.max_upload_mb, "raw_upload_mb": settings.max_raw_upload_mb},
    }
