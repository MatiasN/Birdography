"""Install a pinned ExifTool release, verified by its checksum. Used by CI and the Docker image.

    python3 scripts/install_exiftool.py [--prefix /usr/local]

Distribution packages lag behind (Ubuntu 24.04 ships 12.76, Debian trixie 13.25) and ExifTool learns new
cameras and maker tags every release; `exif.raw_dimensions` relies on Nikon's `CropArea`, for example. The
release is unpacked to `<prefix>/lib/exiftool` and linked as `<prefix>/bin/exiftool`. Needs only Perl and
the standard library. To upgrade, change VERSION and run it: it stops and prints the new TAR_SHA256.
"""

import argparse
import gzip
import hashlib
import io
import shutil
import tarfile
import urllib.request
from pathlib import Path

VERSION = "13.68"
# Of the .tar inside the .tar.gz: GitHub makes these on request, and has changed how it compresses them before.
TAR_SHA256 = "e8f38bb2a7bc6c2dee7bf6977d862c4c0d6511ec1565cc10ebb97680aeb75a2f"
# The tags of ExifTool's own repository. exiftool.org and SourceForge don't keep every release.
URL = f"https://github.com/exiftool/exiftool/archive/refs/tags/{VERSION}.tar.gz"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--prefix", type=Path, default=Path("/usr/local"))
    prefix = parser.parse_args().prefix

    with urllib.request.urlopen(URL, timeout=120) as response:
        data = gzip.decompress(response.read())
    if (digest := hashlib.sha256(data).hexdigest()) != TAR_SHA256:
        raise SystemExit(f"ExifTool {VERSION}: the .tar's sha256 is {digest}, not {TAR_SHA256}")

    target = prefix / "lib" / "exiftool"
    shutil.rmtree(target, ignore_errors=True)
    target.parent.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(data)) as archive:
        archive.extractall(target.parent, filter="data")
    (target.parent / f"exiftool-{VERSION}").rename(target)

    link = prefix / "bin" / "exiftool"
    link.parent.mkdir(parents=True, exist_ok=True)
    link.unlink(missing_ok=True)
    link.symlink_to(target / "exiftool")
    print(f"ExifTool {VERSION} installed in {target}, linked from {link}")


if __name__ == "__main__":
    main()
