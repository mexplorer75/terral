"""Ficheros calculados de cada parcela, en ``data/<tipo>/<parcela>-<clave>.<ext>``.

Se pueden borrar sin perder nada: se vuelven a calcular. La clave resume todo lo que influye en el
resultado, así que un fichero que existe siempre es válido.
"""

from __future__ import annotations

import hashlib
import os
import tempfile
from pathlib import Path

from terral import db

KINDS = {"terrain": "npy", "ortho": "jpg", "trees": "json"}


def key_for(*parts: object) -> str:
    return hashlib.sha256(repr(parts).encode()).hexdigest()[:16]


def path(kind: str, parcel_id: int, key: str) -> Path:
    return db.data_dir() / kind / f"{parcel_id}-{key}.{KINDS[kind]}"


def write(kind: str, parcel_id: int, key: str, data: bytes) -> None:
    """Sustituye lo anterior de la parcela. Escribe aparte y renombra: nadie lee un fichero a medias."""
    target = path(kind, parcel_id, key)
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(dir=target.parent, suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        os.replace(name, target)
    except BaseException:
        Path(name).unlink(missing_ok=True)
        raise
    for old in _files(kind, parcel_id):
        if old != target:
            old.unlink(missing_ok=True)


def _files(kind: str, parcel_id: int) -> list[Path]:
    return list((db.data_dir() / kind).glob(f"{parcel_id}-*"))


def forget(parcel_id: int) -> None:
    for kind in KINDS:
        for old in _files(kind, parcel_id):
            old.unlink(missing_ok=True)
