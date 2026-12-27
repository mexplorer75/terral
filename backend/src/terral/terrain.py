"""Relieve de una parcela: alturas del IGN remuestreadas a una rejilla regular de su marco local.

Una sola rejilla por parcela. Con 1 km de lado como máximo son menos de 200 000 puntos: no hacen falta teselas ni
niveles, y así no hay bordes que casar.

El dato original tiene celdas de 5 m. El paso de 2,5 m no añade detalle: solo evita perderlo al girar la malla
(error medio de 1 a 2 cm frente al IGN; con paso de 5 m, de 3 a 7 cm).
"""

from __future__ import annotations

import hashlib
import os
import tempfile
from dataclasses import dataclass
from pathlib import Path

import httpx
import numpy as np
import shapely
from numpy.typing import NDArray
from pyproj import Transformer

from terral import db
from terral.geo.frame import LocalFrame
from terral.ign import asc
from terral.ign.coverages import Coverage, fetch_grid, terrain_for

STEP = 2.5  # metros entre puntos
MARGIN = 50  # metros de terreno alrededor de la parcela
_VERSION = 1  # se sube si cambia la forma de calcular: descarta lo guardado
_UTM_ZONE = {25830: 30, 4083: 28}


class TerrainError(RuntimeError):
    """El IGN no ha dado un relieve utilizable."""


@dataclass(frozen=True)
class Layout:
    """Rejilla en metros de escena. Fila 0 al norte (``z0``), columna 0 al oeste (``x0``)."""

    x0: float
    z0: float
    cols: int
    rows: int

    @property
    def x(self) -> NDArray[np.float64]:
        return self.x0 + STEP * np.arange(self.cols)

    @property
    def z(self) -> NDArray[np.float64]:
        return self.z0 + STEP * np.arange(self.rows)


@dataclass(frozen=True)
class Terrain:
    layout: Layout
    y: NDArray[np.float32]  # [fila, columna], metros sobre el nivel del mar; NaN donde el IGN no tiene dato
    coverage: Coverage
    key: str


def layout_for(ring_xz: NDArray[np.float64]) -> Layout:
    """Caja de la parcela con margen, ajustada a múltiplos de ``STEP``: editar no desplaza los puntos."""
    low = np.floor((ring_xz.min(axis=0) - MARGIN) / STEP).astype(int)
    high = np.ceil((ring_xz.max(axis=0) + MARGIN) / STEP).astype(int)
    cols, rows = high - low + 1
    return Layout(float(low[0] * STEP), float(low[1] * STEP), int(cols), int(rows))


def resample(grid: asc.Grid, x: NDArray, y: NDArray) -> NDArray[np.float32]:
    """Como ``grid.sample``, pero sin dato fuera de la rejilla en vez de repetir el borde."""
    w, s, e, n = grid.bbox
    inside = (x >= w) & (x <= e) & (y >= s) & (y <= n)
    return np.where(inside, grid.sample(x, y), np.nan).astype(np.float32)


def _download(client: httpx.Client, frame: LocalFrame, layout: Layout, coverage: Coverage) -> NDArray[np.float32]:
    xx, zz = np.meshgrid(layout.x, layout.z)
    lonlat = frame.to_lonlat(np.column_stack([xx.ravel(), zz.ravel()]))
    utm = Transformer.from_crs(
        "+proj=longlat +ellps=GRS80 +no_defs",
        f"+proj=utm +zone={_UTM_ZONE[coverage.epsg]} +ellps=GRS80 +units=m +no_defs",
        always_xy=True,
    )
    e, n = utm.transform(lonlat[:, 0], lonlat[:, 1])
    cell = coverage.cell  # una celda más por lado, para interpolar en los bordes
    try:
        grid = fetch_grid(client, coverage, (e.min() - cell, n.min() - cell, e.max() + cell, n.max() + cell))
    except (httpx.HTTPError, asc.RejillaInvalida) as err:
        raise TerrainError(str(err)) from err
    return resample(grid, e, n).reshape(layout.rows, layout.cols)


def _folder() -> Path:
    return db.data_dir() / "terrain"


def load(client: httpx.Client, parcel_id: int, ring: list[list[float]], origin: tuple[float, float]) -> Terrain:
    """Relieve de la parcela, de disco si ya se descargó para este mismo contorno."""
    frame = LocalFrame(*origin)
    layout = layout_for(frame.to_scene(ring))
    coverage = terrain_for(origin[1])
    key = hashlib.sha256(repr((_VERSION, STEP, coverage, origin, layout)).encode()).hexdigest()[:16]
    path = _folder() / f"{parcel_id}-{key}.npy"
    try:
        y = np.load(path)
        if y.shape == (layout.rows, layout.cols):
            return Terrain(layout, y, coverage, key)
    except (OSError, ValueError, EOFError):
        pass  # no está o quedó dañado: se descarga
    y = _download(client, frame, layout, coverage)
    if np.isnan(y).all():
        raise TerrainError("sin datos en esa zona")
    forget(parcel_id)
    _write(path, y)
    return Terrain(layout, y, coverage, key)


def _write(path: Path, y: NDArray[np.float32]) -> None:
    """Escribe aparte y renombra: nadie lee un fichero a medias."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            np.save(f, y)
        os.replace(name, path)
    except BaseException:
        Path(name).unlink(missing_ok=True)
        raise


def forget(parcel_id: int) -> None:
    for old in _folder().glob(f"{parcel_id}-*.npy"):
        old.unlink(missing_ok=True)


@dataclass(frozen=True)
class Relief:
    """Resumen dentro del contorno."""

    lowest_m: float
    highest_m: float
    slope_pct: float  # media


def summarize(t: Terrain, ring_xz: NDArray[np.float64]) -> Relief | None:
    """``None`` si dentro del contorno falta algún dato: un resumen a medias engañaría."""
    x0, z0 = t.layout.x0, t.layout.z0
    half = STEP / 2
    north = -z0 + half  # la rejilla de ``asc`` guarda bordes de celda; aquí los valores están en los puntos

    def at(values: NDArray, xz: NDArray) -> NDArray:
        return asc.Grid(values, x0 - half, north, STEP, STEP, 0).sample(xz[:, 0], -xz[:, 1])

    xx, zz = np.meshgrid(t.layout.x, t.layout.z)
    nodes = np.column_stack([xx.ravel(), zz.ravel()])
    inside = nodes[shapely.contains_xy(shapely.Polygon(ring_xz), nodes[:, 0], nodes[:, 1])]
    heights = at(t.y, np.vstack([ring_xz, inside]))
    down, across = np.gradient(t.y.astype(float), STEP)
    # Una parcela muy estrecha puede no contener ningún punto de la rejilla.
    slope = at(np.hypot(down, across), inside if len(inside) else ring_xz)
    if np.isnan(heights).any() or np.isnan(slope).any():
        return None
    return Relief(
        round(float(heights.min()), 1), round(float(heights.max()), 1), round(float(slope.mean()) * 100, 1)
    )
