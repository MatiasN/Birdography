from typing import Annotated

from fastapi import Depends, HTTPException
from sqlalchemy import create_engine, func
from sqlalchemy.orm import Session

from app.config import settings

engine = create_engine(settings.database_url, pool_pre_ping=True)


def get_db():
    with Session(engine) as session:
        yield session


# "function": the connection goes back to the pool before the answer is sent and before background tasks run. By
# default it would be held until the last byte is out, and a few slow downloads would leave none for other requests.
DB = Annotated[Session, Depends(get_db, scope="function")]


def visible(db: Session, model, row_id: int, owner=None):
    """The row with this id, or None when it doesn't exist, is in the trash or (with `owner`) is someone else's."""
    row = db.get(model, row_id)
    if row is None or row.deleted_at is not None or (owner is not None and row.owner_id != owner.id):
        return None
    return row


def visible_or_404(db: Session, model, row_id: int, detail: str, owner=None):
    """`visible`, answering 404 with `detail` instead of None."""
    row = visible(db, model, row_id, owner)
    if row is None:
        raise HTTPException(404, detail)
    return row


def contains(column, text: str):
    """Whether the column has the text in it, taken literally and compared as `normalize` does."""
    return normalize(column).like(normalize(f"%{_literal(text)}%"))


def starts_with(column, text: str):
    """The same, at its start."""
    return normalize(column).like(normalize(f"{_literal(text)}%"))


def _literal(text: str) -> str:
    """The text for a LIKE, where %, _ and \\ have a meaning."""
    return text.replace("\\", r"\\").replace("%", r"\%").replace("_", r"\_")


def normalize(value):
    """Case-, accent- and hyphen-insensitive form, so 'garca real' matches 'Garça-real'."""
    return func.unaccent(func.lower(func.replace(value, "-", " ")))
