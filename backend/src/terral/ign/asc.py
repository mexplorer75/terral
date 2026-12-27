"""Rejillas de alturas en ASCII Grid, tal como las devuelven los WCS del IGN.

Se pide ASC y no GeoTIFF: el GeoTIFF de estos servicios llega en enteros de 16 bits, es decir, con las
alturas redondeadas al metro. En ASC conservan los milímetros.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import ArrayLike, NDArray


class RejillaInvalida(ValueError):
    """La respuesta no es una rejilla ASC utilizable."""


@dataclass(frozen=True)
class Grid:
    """Filas de norte a sur. ``west`` y ``north`` son BORDES de celda; el valor está en su centro."""

    z: NDArray[np.float32]
    west: float
    north: float
    dx: float
    dy: float
    epsg: int

    @property
    def bbox(self) -> tuple[float, float, float, float]:
        rows, cols = self.z.shape
        return self.west, self.north - rows * self.dy, self.west + cols * self.dx, self.north

    def sample(self, x: ArrayLike, y: ArrayLike) -> NDArray[np.float64]:
        """Altura bilineal en coordenadas del propio EPSG; fuera de la rejilla repite el borde."""
        rows, cols = self.z.shape
        c = np.clip((np.asarray(x, float) - self.west) / self.dx - 0.5, 0, cols - 1)
        r = np.clip((self.north - np.asarray(y, float)) / self.dy - 0.5, 0, rows - 1)
        c0, r0 = np.floor(c).astype(int), np.floor(r).astype(int)
        c1, r1 = np.minimum(c0 + 1, cols - 1), np.minimum(r0 + 1, rows - 1)
        fc, fr = c - c0, r - r0
        top = self.z[r0, c0] * (1 - fc) + self.z[r0, c1] * fc
        bottom = self.z[r1, c0] * (1 - fc) + self.z[r1, c1] * fc
        return top * (1 - fr) + bottom * fr


_KEYS = {"ncols", "nrows", "xllcorner", "yllcorner", "cellsize", "dx", "dy", "nodata_value"}


def parse(raw: bytes, epsg: int) -> Grid:
    """Lee la rejilla, venga sola o dentro de un multipart de WCS 2.0."""
    text = raw.decode("latin-1")
    start = text.lower().find("ncols")
    if start < 0:
        raise RejillaInvalida(f"El WCS no ha devuelto una rejilla: {text[:200]!r}")
    tokens = text[start:].split()
    head: dict[str, float] = {}
    i = 0
    while i + 1 < len(tokens) and tokens[i].lower() in _KEYS:
        head[tokens[i].lower()] = float(tokens[i + 1])
        i += 2
    try:
        cols, rows = int(head["ncols"]), int(head["nrows"])
        # Si la caja no encaja en la malla, el IGN manda dx/dy en vez de cellsize.
        dx = head["cellsize"] if "cellsize" in head else head["dx"]
        dy = head["cellsize"] if "cellsize" in head else head["dy"]
        z = np.array(tokens[i : i + rows * cols], np.float32).reshape(rows, cols)
        west, south = head["xllcorner"], head["yllcorner"]
    except (KeyError, ValueError) as e:
        raise RejillaInvalida(f"Rejilla incompleta: {e}") from e
    # El hueco se marca como NaN: quien construye la malla decide, nunca una altura inventada.
    z[(z < -500) | (z > 9000) | (z == head.get("nodata_value", -9999.0))] = np.nan
    return Grid(z=z, west=west, north=south + rows * dy, dx=dx, dy=dy, epsg=epsg)
