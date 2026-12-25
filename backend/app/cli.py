import argparse
import os
from datetime import timedelta
from getpass import getpass
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import derivatives, exif, exiftool, places, species_list, storage, taxonomy, trash
from app.auth import create_user, password_problem, restore_user, set_password
from app.config import settings
from app.db import engine
from app.models import Photo, PhotoFile, User
from app.species import merge, tag_from_keywords


def drop_root() -> None:
    """`docker compose exec` bypasses the image's entrypoint and runs as root. Files the CLI writes (previews,
    thumbnails) must belong to the backend's user, so inside the image (PUID set) it switches to that user first."""
    if os.geteuid() != 0 or not os.environ.get("PUID"):
        return
    uid = int(os.environ["PUID"])
    gid = int(os.environ.get("PGID") or uid)
    os.setgroups([])
    os.setgid(gid)
    os.setuid(uid)


def main():
    drop_root()
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("create-user", help="create an account").add_argument("email")
    commands.add_parser("set-password", help="reset a password; ends every session of the account").add_argument(
        "email"
    )
    commands.add_parser("restore-user", help="take an account out of the trash").add_argument("email")
    restore = commands.add_parser("restore", help="take a photo, location or species out of the trash")
    restore.add_argument("kind", choices=["photo", "location", "species"])
    restore.add_argument("id", type=int)
    purge = commands.add_parser("purge-trash", help="permanently delete what has been in the trash long enough")
    purge.add_argument("--days", type=int, default=settings.trash_days, help="retention in days (default TRASH_DAYS)")
    derived = commands.add_parser("backfill-derivatives", help="generate missing previews and thumbnails")
    derived.add_argument("--photo", type=int, help="only this photo id")
    reread = commands.add_parser("reread-metadata", help="read EXIF again with ExifTool and update the catalog")
    reread.add_argument("--photo", type=int, help="only this photo id")
    commands.add_parser("tag-from-keywords", help="give photos without a species those their keywords name")
    commands.add_parser("group-photos", help="put photos that have a position and no place in one")
    verify = commands.add_parser("verify-files", help="check that every file in the catalog is on disk, intact")
    verify.add_argument("--checksums", action="store_true", help="also compare SHA-256 hashes (reads every file)")
    commands.add_parser("import-species", help="load or update the built-in species list (no internet needed)")
    species = commands.add_parser("import-taxonomy", help="load eBird's species list instead (downloads it)")
    species.add_argument(
        "--dir", type=Path, help="use <locale>.json files here when present, and save what is downloaded there"
    )
    species.add_argument("--if-missing", action="store_true", help="do nothing if every species is loaded already")
    merger = commands.add_parser("merge-species", help="move a hand-added species' photos to another, and trash it")
    merger.add_argument("source", type=int, help="id of the species added by hand")
    merger.add_argument("target", type=int, help="id of the species it really is (usually an eBird one)")
    args = parser.parse_args()

    with Session(engine) as db:
        if args.command == "create-user":
            user = create_user(db, args.email, ask_password())
            print(f"Created user {user.id}: {user.email}")
        elif args.command == "set-password":
            user = db.scalar(select(User).where(User.email == args.email.lower()))
            if not user:
                raise SystemExit(f"No user with email {args.email}")
            set_password(db, user, ask_password())
            print(f"Password changed for {user.email}; existing sessions are logged out")
        elif args.command == "restore-user":
            try:
                user = restore_user(db, args.email)
            except LookupError as err:
                raise SystemExit(str(err)) from None
            print(f"Restored user {user.id}: {user.email}")
        elif args.command == "restore":
            row = db.get(trash.RESTORABLE[args.kind], args.id)
            if not row:
                raise SystemExit(f"No {args.kind} with id {args.id}")
            row.deleted_at = None
            db.commit()
            print(f"Restored {args.kind} {args.id}")
        elif args.command == "purge-trash":
            counts = trash.purge(db, retention=timedelta(days=args.days))
            counts["temp files"] = storage.sweep_temp()
            print(", ".join(f"{n} {name}" for name, n in counts.items()) + " purged")
        elif args.command == "backfill-derivatives":
            backfill_derivatives(db, args.photo)
        elif args.command == "verify-files":
            if verify_files(db, checksums=args.checksums):
                raise SystemExit(1)
        elif args.command == "tag-from-keywords":
            print(f"{tag_from_keywords(db)} photos tagged")
        elif args.command == "group-photos":
            print(f"{places.group(db)} photos grouped")
        elif args.command == "merge-species":
            merge_species(db, args.source, args.target)
        elif args.command == "import-species":
            import_species(db)
        elif args.command == "import-taxonomy":
            import_taxonomy(db, args.dir, if_missing=args.if_missing)
        else:  # reread-metadata; argparse rejects anything else
            reread_metadata(db, args.photo)


def ask_password() -> str:
    password = getpass("Password: ")
    if problem := password_problem(password):
        raise SystemExit(problem)
    if password != getpass("Repeat password: "):
        raise SystemExit("Passwords do not match")
    return password


def merge_species(db: Session, source_id: int, target_id: int) -> None:
    try:
        target, source, moved = merge(db, source_id, target_id)
    except (LookupError, ValueError) as err:
        raise SystemExit(f"merge-species: {err}") from None
    name = source.scientific_name
    print(f"Moved {moved} photos from {name} to {target.scientific_name}; {name} is in the trash")


def import_species(db: Session) -> None:
    for line in species_list.load(db, species_list.read()).lines():
        print(line)
    print(species_list.ATTRIBUTION)


def import_taxonomy(db: Session, directory: Path | None = None, if_missing: bool = False) -> None:
    try:
        if directory is None:
            print(f"Downloading the eBird taxonomy (version {taxonomy.latest_version() or 'unknown'})...", flush=True)
        species = taxonomy.entries(taxonomy.fetch(directory))
    except taxonomy.TaxonomyError as err:
        raise SystemExit(f"import-taxonomy: {err}") from None
    if if_missing and taxonomy.loaded(db, species):
        print(f"All {len(species)} eBird species are loaded already")
        return
    for line in taxonomy.load(db, species).lines():
        print(line)
    print(taxonomy.ATTRIBUTION)


def backfill_derivatives(db: Session, photo_id: int | None = None) -> int:
    """Generate the previews and thumbnails photos are missing (failed or lost background jobs)."""
    query = select(Photo).where(Photo.deleted_at.is_(None))
    if photo_id is not None:
        query = query.where(Photo.id == photo_id)
    updated = 0
    for photo in db.scalars(query):
        written = derivatives.build(photo)
        if written:
            db.commit()
            updated += 1
    print(f"{updated} photos updated")
    return updated


def reread_metadata(db: Session, photo_id: int | None = None) -> int:
    """Run ExifTool again on every original and rewrite the metadata columns; what the user set by hand is kept.

    For photos uploaded while ExifTool could not read them (missing, timed out, failed on the file) and after an
    ExifTool upgrade. Trashed photos are included so that restoring one brings current metadata back.
    """
    query = select(Photo)
    if photo_id is not None:
        query = query.where(Photo.id == photo_id)
    updated = 0
    for photo in db.scalars(query):
        original = photo.file("original")
        if original is None or not storage.path(original.path).exists():
            print(f"photo {photo.id}: original missing, skipped")
            continue
        try:
            meta = exif.read(storage.path(original.path), position=exif.manual_position(photo))
        except exiftool.ExifToolError as err:
            print(f"photo {photo.id}: {err}, skipped")
            continue
        exif.apply(photo, meta, keep_manual=True)
        if original.is_raw:
            original.width, original.height = exif.raw_dimensions(meta["exif"])
        db.flush()
        db.refresh(photo, ["lat", "lon"])
        places.assign(db, photo, photo.lat, photo.lon)
        db.commit()  # one by one: `assign` holds up the account's uploads until then
        updated += 1
    print(f"{updated} photos updated")
    return updated


def verify_files(db: Session, checksums: bool = False) -> int:
    """Compare `photo_files` with the upload directory, after a restore for example. Prints what is wrong and
    returns the number of missing or damaged files; files no row refers to are listed but harmless."""
    root = Path(settings.upload_dir)
    missing = damaged = checked = 0
    known = set()
    for file in db.scalars(select(PhotoFile).order_by(PhotoFile.id)):
        known.add(file.path)
        checked += 1
        stored = storage.path(file.path)
        if not stored.is_file():
            print(f"missing: {file.path} (photo {file.photo_id}, {file.kind})")
            missing += 1
            continue
        if stored.stat().st_size != file.size_bytes or (checksums and storage.digest(file.path)[1] != file.sha256):
            print(f"damaged: {file.path} (photo {file.photo_id}, {file.kind})")
            damaged += 1
    unreferenced = 0
    for stored in sorted(root.rglob("*")):
        relative = stored.relative_to(root)
        # Dot directories are not catalog files: upload temp files, photos set aside by restore.sh.
        if stored.is_file() and not relative.parts[0].startswith(".") and str(relative) not in known:
            print(f"unreferenced: {relative}")
            unreferenced += 1
    print(f"{checked} files checked: {missing} missing, {damaged} damaged, {unreferenced} unreferenced")
    return missing + damaged


if __name__ == "__main__":  # pragma: no cover
    main()
