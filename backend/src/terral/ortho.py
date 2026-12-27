"""Foto aérea de una parcela, girada y ajustada a su marco local para que caiga sobre el relieve.

El IGN la sirve en UTM, que está girado respecto a la escena (4,6 grados en Menorca). Se descarga a trozos y se
remuestrea a una sola imagen que cubre exactamente la rejilla del relieve.
"""

from __future__ import annotations

import io
import math
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

import httpx
import numpy as np
from PIL import Image

from terral import cache
from terral.geo.frame import LocalFrame
from terral.ign.coverages import Coverage, OrthoError, fetch_ortho, terrain_for
from terral.terrain import Layout, layout_for, to_utm

__all__ = ["OrthoError", "Plan", "load", "plan"]

PIXEL = 0.25  # metros: el máximo detalle de la PNOA
MAX_PX = 4096  # lado de textura que admite casi cualquier gráfica, también en móviles
QUALITY = 88
_TILE = 2048  # píxeles por petición
_CELL = 256  # la transformación se calcula cada tantos píxeles y se interpola entre medias
_BORDER = 4  # píxeles de más alrededor, para interpolar en los bordes
_VERSION = 1


@dataclass(frozen=True)
class Plan:
    origin: tuple[float, float]
    layout: Layout
    coverage: Coverage
    width: int
    height: int
    key: str


def plan(ring: list[list[float]], origin: tuple[float, float]) -> Plan:
    layout = layout_for(LocalFrame(*origin).to_scene(ring))
    w, h = layout.size_m
    pixel = max(PIXEL, max(w, h) / MAX_PX)
    width, height = round(w / pixel), round(h / pixel)
    coverage = terrain_for(origin[1])
    key = cache.key_for(_VERSION, origin, layout, coverage.epsg, width, height, QUALITY)
    return Plan(origin, layout, coverage, width, height, key)


def load(client: httpx.Client, parcel_id: int, p: Plan) -> bytes:
    try:
        return cache.path("ortho", parcel_id, p.key).read_bytes()
    except OSError:
        pass
    out = io.BytesIO()
    build(client, p).save(out, "JPEG", quality=QUALITY, optimize=True)
    cache.write("ortho", parcel_id, p.key, out.getvalue())
    return out.getvalue()


def build(client: httpx.Client, p: Plan) -> Image.Image:
    # Cuadrícula de puntos de control: píxel de la foto final -> UTM.
    cols = np.unique(np.append(np.arange(0, p.width, _CELL), p.width))
    rows = np.unique(np.append(np.arange(0, p.height, _CELL), p.height))
    w, h = p.layout.size_m
    xx, zz = np.meshgrid(p.layout.x0 + cols * w / p.width, p.layout.z0 + rows * h / p.height)
    e, n = to_utm(LocalFrame(*p.origin), p.coverage, np.column_stack([xx.ravel(), zz.ravel()]))

    pixel = max(w / p.width, PIXEL)
    west = math.floor(e.min() / pixel - _BORDER) * pixel
    north = math.ceil(n.max() / pixel + _BORDER) * pixel
    source = _mosaic(
        client,
        p.coverage.epsg,
        west,
        north,
        pixel,
        math.ceil((e.max() - west) / pixel) + _BORDER,
        math.ceil((north - n.min()) / pixel) + _BORDER,
    )
    px = ((e - west) / pixel).reshape(xx.shape)
    py = ((north - n) / pixel).reshape(xx.shape)
    mesh = []
    for r in range(len(rows) - 1):
        for c in range(len(cols) - 1):
            corners = [(r, c), (r + 1, c), (r + 1, c + 1), (r, c + 1)]  # NO, SO, SE, NE: el orden de Pillow
            quad = [float(v) for i in corners for v in (px[i], py[i])]
            mesh.append(((int(cols[c]), int(rows[r]), int(cols[c + 1]), int(rows[r + 1])), quad))
    return source.transform((p.width, p.height), Image.Transform.MESH, mesh, Image.Resampling.BICUBIC)


def _mosaic(
    client: httpx.Client, epsg: int, west: float, north: float, pixel: float, width: int, height: int
) -> Image.Image:
    """Foto UTM con su esquina noroeste en ``(west, north)``, pedida a trozos."""

    def fetch(at: tuple[int, int]) -> tuple[tuple[int, int], Image.Image]:
        x, y = at
        w, h = min(_TILE, width - x), min(_TILE, height - y)
        bbox = (west + x * pixel, north - (y + h) * pixel, west + (x + w) * pixel, north - y * pixel)
        try:
            image = Image.open(io.BytesIO(fetch_ortho(client, bbox, epsg, w, h))).convert("RGB")
        except (httpx.HTTPError, OSError) as err:
            raise OrthoError(str(err)) from err
        if image.size != (w, h):
            raise OrthoError(f"El WMS ha devuelto {image.size} en vez de {(w, h)}")
        return at, image

    mosaic = Image.new("RGB", (width, height))
    corners = [(x, y) for y in range(0, height, _TILE) for x in range(0, width, _TILE)]
    with ThreadPoolExecutor(4) as pool:
        for at, image in pool.map(fetch, corners):
            mosaic.paste(image, at)
    return mosaic
