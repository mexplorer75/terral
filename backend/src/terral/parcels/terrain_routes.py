"""Relieve de una parcela guardada: descripción en JSON y alturas en binario."""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import asdict
from typing import Annotated, Literal

import httpx
import numpy as np
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel

from terral import terrain
from terral.geo.frame import LocalFrame
from terral.ign.coverages import new_client
from terral.parcels.routes import Db, get_parcel

router = APIRouter(prefix="/api/parcels/{parcel_id}/terrain", tags=["relieve"])


class ReliefOut(BaseModel):
    lowest_m: float
    highest_m: float
    slope_pct: float


class TerrainOut(BaseModel):
    # Punto (fila, columna) en la escena: x = x0 + columna·step, z = z0 + fila·step.
    x0: float
    z0: float
    step: float
    cols: int
    rows: int
    # Para pedir las alturas: cambia si cambia el contorno, así el navegador puede guardarlas.
    key: str
    missing: int  # puntos sin dato
    relief: ReliefOut | None
    source_cell_m: float
    attribution: Literal["CC BY 4.0 scne.es"] = "CC BY 4.0 scne.es"


def client() -> Iterator[httpx.Client]:
    with new_client() as c:
        yield c


Client = Annotated[httpx.Client, Depends(client, scope="function")]


def _load(parcel_id: int, db: Db, c: Client) -> tuple[terrain.Terrain, np.ndarray]:
    p = get_parcel(db, parcel_id)
    origin = (p.origin_lon, p.origin_lat)
    try:
        t = terrain.load(c, p.id, p.ring, origin)
    except terrain.TerrainError as e:
        raise HTTPException(502, "El IGN no ha dado el relieve de esta parcela. Vuelve a intentarlo.") from e
    return t, LocalFrame(*origin).to_scene(p.ring)


Loaded = Annotated[tuple[terrain.Terrain, np.ndarray], Depends(_load)]


@router.get("")
def describe(loaded: Loaded) -> TerrainOut:
    t, ring = loaded
    relief = terrain.summarize(t, ring)
    return TerrainOut(
        **asdict(t.layout),
        step=terrain.STEP,
        key=t.key,
        missing=int(np.isnan(t.y).sum()),
        relief=ReliefOut(**asdict(relief)) if relief else None,
        source_cell_m=t.coverage.cell,
    )


@router.get("/{key}", response_class=Response)
def heights(key: str, loaded: Loaded) -> Response:
    """``float32`` little-endian, fila a fila de norte a sur. NaN donde no hay dato."""
    t, _ = loaded
    if key != t.key:
        raise HTTPException(404, "El contorno de la parcela ha cambiado. Vuelve a cargarla.")
    return Response(
        t.y.astype("<f4").tobytes(),
        media_type="application/octet-stream",
        headers={"Cache-Control": "private, max-age=31536000, immutable"},
    )
