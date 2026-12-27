"""Base de datos SQLite. Vive en ``data/terral.db``; ``TERRAL_DATA_DIR`` cambia la carpeta de datos."""

from __future__ import annotations

import os
from collections.abc import Iterator
from functools import lru_cache
from pathlib import Path

from sqlalchemy import Engine
from sqlmodel import Session, SQLModel, create_engine

DEFAULT_DIR = Path(__file__).resolve().parents[3] / "data"


def data_dir() -> Path:
    return Path(os.environ.get("TERRAL_DATA_DIR") or DEFAULT_DIR)


@lru_cache(maxsize=1)
def engine() -> Engine:
    folder = data_dir()
    folder.mkdir(parents=True, exist_ok=True)
    return create_engine(f"sqlite:///{folder / 'terral.db'}", connect_args={"check_same_thread": False})


def create_tables() -> None:
    SQLModel.metadata.create_all(engine())


def session() -> Iterator[Session]:
    with Session(engine()) as s:
        yield s
