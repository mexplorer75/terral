"""Relieve, foto y árboles de una parcela guardada."""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import asdict
from typing import Annotated, Literal

import httpx
import numpy as np
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel

from terral import ortho, terrain, trees
from terral.geo.frame import LocalFrame
from terral.ign.coverages import new_client
from terral.parcels.models import Parcel, TreeEdit, TreeEditList, TreeEdits
from terral.parcels.routes import Db, get_parcel

router = APIRouter(prefix="/api/parcels/{parcel_id}", tags=["relieve"])
# La clave de la dirección cambia con el contenido: el navegador puede guardarlo para siempre.
CHANGED = "El contorno de la parcela ha cambiado. Vuelve a cargarla."
FOREVER = {"Cache-Control": "private, max-age=31536000, immutable"}


class ReliefOut(BaseModel):
    lowest_m: float
    highest_m: float
    slope_pct: float


class OrthoOut(BaseModel):
    """Foto que cubre justo la rejilla: su esquina noroeste es el punto (0, 0) y la sureste, el último."""

    key: str
    width: int
    height: int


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
    ortho: OrthoOut
    attribution: Literal["CC BY 4.0 scne.es"] = "CC BY 4.0 scne.es"


class TreeOut(BaseModel):
    x: float  # metros de escena, en el centro de la copa
    z: float
    radius_m: float
    height_m: float
    measured: bool  # altura del LiDAR; si no, estimada por el ancho de la copa
    color: str


class TreesOut(BaseModel):
    trees: list[TreeOut]  # tal como se detectaron
    edits: list[TreeEdit]  # lo corregido a mano, que se aplica encima
    attribution: Literal["CC BY 4.0 scne.es"] = "CC BY 4.0 scne.es"


def client() -> Iterator[httpx.Client]:
    with new_client() as c:
        yield c


Client = Annotated[httpx.Client, Depends(client, scope="function")]


def _saved(parcel_id: int, db: Db) -> Parcel:
    return get_parcel(db, parcel_id)


Saved = Annotated[Parcel, Depends(_saved)]


def _load(p: Saved, c: Client) -> tuple[terrain.Terrain, np.ndarray]:
    origin = (p.origin_lon, p.origin_lat)
    try:
        t = terrain.load(c, p.id, p.ring, origin)
    except terrain.TerrainError as e:
        raise HTTPException(502, "El IGN no ha dado el relieve de esta parcela. Vuelve a intentarlo.") from e
    return t, LocalFrame(*origin).to_scene(p.ring)


Loaded = Annotated[tuple[terrain.Terrain, np.ndarray], Depends(_load)]


@router.get("/terrain")
def describe(p: Saved, loaded: Loaded) -> TerrainOut:
    t, ring = loaded
    relief = terrain.summarize(t, ring)
    photo = ortho.plan(p.ring, (p.origin_lon, p.origin_lat))
    return TerrainOut(
        **asdict(t.layout),
        step=terrain.STEP,
        key=t.key,
        missing=int(np.isnan(t.y).sum()),
        relief=ReliefOut(**asdict(relief)) if relief else None,
        source_cell_m=t.coverage.cell,
        ortho=OrthoOut(key=photo.key, width=photo.width, height=photo.height),
    )


@router.get("/terrain/{key}", response_class=Response)
def heights(key: str, loaded: Loaded) -> Response:
    """``float32`` little-endian, fila a fila de norte a sur. NaN donde no hay dato."""
    t, _ = loaded
    if key != t.key:
        raise HTTPException(404, CHANGED)
    return Response(
        t.y.astype("<f4").tobytes(),
        media_type="application/octet-stream",
        headers=FOREVER,
    )


@router.get("/ortho/{key}", response_class=Response)
def photo(key: str, p: Saved, c: Client) -> Response:
    """JPEG con el norte de la escena arriba. La primera vez se monta con fotos del IGN."""
    wanted = ortho.plan(p.ring, (p.origin_lon, p.origin_lat))
    if key != wanted.key:
        raise HTTPException(404, CHANGED)
    try:
        image = ortho.load(c, p.id, wanted)
    except ortho.OrthoError as e:
        raise HTTPException(502, "El IGN no ha dado la foto de esta parcela. Vuelve a intentarlo.") from e
    return Response(image, media_type="image/jpeg", headers=FOREVER)


@router.get("/trees")
def crowns(p: Saved, c: Client, db: Db) -> TreesOut:
    """Árboles vistos en la foto. La primera vez tarda unos segundos: hay que buscarlos."""
    origin = (p.origin_lon, p.origin_lat)
    ring = LocalFrame(*origin).to_scene(p.ring)
    try:
        found = trees.load(c, p.id, ortho.plan(p.ring, origin), ring)
    except (ortho.OrthoError, trees.TreesError) as e:
        raise HTTPException(502, "No se han podido buscar los árboles. Vuelve a intentarlo.") from e
    saved = db.get(TreeEdits, p.id)
    return TreesOut(trees=[TreeOut(**asdict(t)) for t in found], edits=saved.edits if saved else [])


@router.put("/trees/edits", status_code=204)
def save_edits(body: TreeEditList, p: Saved, db: Db) -> None:
    """Sustituye todas las correcciones de la parcela."""
    row = db.get(TreeEdits, p.id) or TreeEdits(parcel_id=p.id, edits=[])
    row.edits = [e.model_dump(mode="json") for e in body.edits]
    db.add(row)
    db.commit()
