"""Árboles de una parcela, buscados uno a uno en la foto aérea del IGN.

No es inteligencia artificial: son filtros de imagen con reglas fijas, así que acierta más con copas separadas que
con copas que se tocan (medido en ``docs/02-arboles.md``). Una copa es una mancha redonda, verde o más
oscura que el suelo, que no es una sombra; un sembrado o una pradera son lisos.

La altura sale del LiDAR del IGN (dato de 2,5 m, primera cobertura, años más viejo que la foto) solo si cuadra con
el ancho de la copa. Si no, se estima por ese ancho, y cada árbol dice de dónde viene la suya.
"""

from __future__ import annotations

import io
import json
import math
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass
from functools import cached_property
from itertools import repeat

import httpx
import numpy as np
import shapely
from numpy.typing import NDArray
from PIL import Image
from scipy import ndimage as ndi

from terral import cache, ortho
from terral.geo.frame import LocalFrame
from terral.ign import asc
from terral.ign.coverages import VEGETATION, fetch_grid
from terral.terrain import to_utm

_VERSION = 2  # se sube si cambia la detección: descarta lo guardado
RADII = np.geomspace(0.5, 4.5, 10)  # metros
LARGE = 1.25  # desde este radio se distingue la textura de la copa
_TILE_M = 200
_PAD_M = 16  # solape entre trozos: lo que alcanza a mirar el filtro más ancho

Array = NDArray[np.float32]


class TreesError(RuntimeError):
    """No se han podido buscar los árboles."""


@dataclass(frozen=True)
class Tree:
    x: float  # metros de escena
    z: float
    radius_m: float
    height_m: float
    measured: bool  # la altura sale del LiDAR; si no, está estimada por el ancho de la copa
    color: str  # el de su copa en la foto


@dataclass(frozen=True)
class Crown:
    row: float
    col: float
    radius_m: float
    rgb: tuple[int, int, int]


@dataclass(frozen=True, eq=False)
class _Blob:
    """Mancha redonda candidata a copa. Su ventana es el trozo de foto que la rodea."""

    row: int
    col: int
    radius: float
    strength: float
    window: tuple[slice, slice]
    distance: Array  # de cada píxel de la ventana al centro, en metros

    @cached_property
    def inside(self) -> NDArray[np.bool_]:
        return self.distance <= max(self.radius * 0.8, 0.3)

    @cached_property
    def ring(self) -> NDArray[np.bool_]:
        """Corona de fuera, separada un poco del borde."""
        return (self.distance > self.radius * 1.35 + 0.15) & (self.distance <= self.radius * 2 + 0.3)


def _sigmoid(v: Array) -> Array:
    return 1 / (1 + np.exp(-v))


def _signals(rgb: Array, px: float) -> tuple[Array, Array, Array]:
    """Cuánto parece copa cada píxel (0 a 1) por ser verde, por ser oscuro, y su luminosidad."""
    r, g, b = (ndi.gaussian_filter(rgb[..., i], 0.2 / px) for i in range(3))
    total = r + g + b + 1
    light = 0.3 * r + 0.59 * g + 0.11 * b
    around = ndi.gaussian_filter(light, 8 / px, truncate=2)
    darker = np.clip((around - light) / (around + 20), -0.5, 0.6)
    blue = (b - g) / total
    green = _sigmoid(((2 * g - r - b) / total + 0.1 * darker - 0.035) / 0.012)
    green *= 1 - _sigmoid((blue + 0.004) / 0.006)  # las sombras tiran a azul
    dark = _sigmoid((darker - 0.17) / 0.03) * (1 - _sigmoid((blue - 0.018) / 0.005))
    return green, dark, light


def _blobs(signal: Array, px: float, floor: Array) -> Iterator[_Blob]:
    """Manchas redondas de ``signal``, de la más clara a la más dudosa (laplaciano de gaussiana).

    ``floor`` es la nitidez mínima para cada radio de ``RADII``.
    """
    sigmas = RADII / px / math.sqrt(2)
    response = np.stack([-s * s * ndi.gaussian_laplace(signal, s) for s in sigmas])
    peaks = (response == ndi.maximum_filter(response, size=(3, 5, 5))) & (response > floor[:, None, None])
    size, rows, cols = np.nonzero(peaks)
    strength = response[size, rows, cols]
    height, width = signal.shape
    for i in np.argsort(-strength * np.sqrt(RADII[size])):
        radius, row, col = float(RADII[size[i]]), int(rows[i]), int(cols[i])
        reach = int(radius * 2.2 / px) + 3
        window = (
            slice(max(0, row - reach), min(height, row + reach + 1)),
            slice(max(0, col - reach), min(width, col + reach + 1)),
        )
        dy, dx = np.ogrid[window]
        blob = _Blob(row, col, radius, float(strength[i]), window, np.hypot(dy - row, dx - col) * px)
        if blob.ring.any():
            yield blob


def _contrast(light: Array, b: _Blob) -> float:
    """Cuánto más oscura es la mancha que el suelo de alrededor (0 a 1)."""
    ground = float(np.median(light[b.window][b.ring])) + 1
    return (ground - float(light[b.window][b.inside].mean())) / ground


def _is_green_crown(b: _Blob, green: Array, light: Array, texture: Array) -> bool:
    c, li = green[b.window], light[b.window]
    fill, around, contrast = float(c[b.inside].mean()), float(c[b.ring].mean()), _contrast(light, b)
    if b.radius < LARGE:
        # Un plantón son pocos píxeles: solo se admite si resalta y no toca nada verde.
        return fill >= 0.4 and contrast >= 0.33 and around <= (0.1 if b.radius < 0.75 else 0.2)
    leafy = (b.distance <= b.radius * 1.6) & (c > 0.5)
    if fill < 0.5 or leafy.sum() < 9:
        return False
    if around < 0.25 and contrast > 0.3:
        return True
    # Si toca otro verde hace falta ver hojas: un sembrado, una pradera o un seto en hilera son lisos.
    return bool(texture[b.window][leafy].std() / (li[leafy].mean() + 1) >= 0.125)


def _is_dark_crown(b: _Blob, dark: Array, light: Array) -> bool:
    c = dark[b.window]
    around = float(c[b.ring].mean())
    # En una hilera cada copa roza a la siguiente: vale si aun así se distingue como mancha redonda.
    separate = around < 0.2 or (b.radius > 1 and around < 0.55 and b.strength > 0.4)
    return separate and float(c[b.inside].mean()) > 0.6 and _contrast(light, b) > (0.33 if around < 0.2 else 0.2)


def find_crowns(rgb: NDArray[np.uint8], px: float) -> list[Crown]:
    """Copas de una foto con ``px`` metros por píxel, sin repetir.

    Primero las verdes. Luego las que tienen el tono del suelo pero más oscuro, como muchos olivos: solo si están
    aisladas y no son la sombra de una verde.
    """
    image = rgb.astype(np.float32)
    green, dark, light = _signals(image, px)
    # Entre copas que se tocan solo queda la luz: la cima brilla y la junta está oscura.
    lit = green * np.clip(light / (ndi.gaussian_filter(light, 3 / px) + 5), 0.4, 1.6) ** 0.7
    texture = ndi.gaussian_filter(light, 0.25 / px) - ndi.gaussian_filter(light, 1.5 / px)

    found: list[_Blob] = []
    taken = np.zeros(light.shape, bool)
    for b in _blobs(lit, px, np.where(RADII < LARGE, 0.2, 0.25)):
        if taken[b.window][b.inside].mean() <= 0.25 and _is_green_crown(b, green, light, texture):
            taken[b.window] |= b.distance <= b.radius * 1.05
            found.append(b)

    # Fila, columna y radio de cada una, para medir distancias a todas de golpe.
    known = np.array([(f.row, f.col, f.radius) for f in found]).reshape(-1, 3)
    for b in _blobs(dark, px, np.where(RADII < 0.75, np.inf, 0.25)):
        if not _is_dark_crown(b, dark, light):
            continue
        radii = known[:, 2]
        gap = np.hypot(known[:, 0] - b.row, known[:, 1] - b.col) * px - radii
        touching = float(dark[b.window][b.ring].mean()) >= 0.2
        # Pegado a una copa bastante mayor es un jirón suyo o su sombra. En una hilera son parecidas.
        if touching and ((gap < b.radius * 2 + 0.5) & (radii > 1.4 * b.radius)).any():
            continue
        near = gap < b.radius * 1.2 - radii * 0.2
        # Un trozo verde pequeño dentro de una copa oscura es esa misma copa, no otra.
        if (radii[near] > 0.65 * b.radius).any():
            continue
        found = [f for f, drop in zip(found, near, strict=True) if not drop] + [b]
        known = np.vstack([known[~near], (b.row, b.col, b.radius)])

    crowns = []
    for b in found:
        weight = np.maximum(green, dark)[b.window] * b.inside + 1e-6 * b.inside
        mean = np.average(image[b.window].reshape(-1, 3), axis=0, weights=weight.ravel())
        crowns.append(Crown(b.row, b.col, round(b.radius, 2), tuple(int(v) for v in mean)))
    return crowns


def _by_tiles(image: Image.Image, px: float, wanted: shapely.Polygon) -> list[Crown]:
    """Busca a trozos, para que una parcela de 1 km no llene la memoria. ``wanted`` está en píxeles."""
    step, pad = round(_TILE_M / px), round(_PAD_M / px)
    shapely.prepare(wanted)
    corners = [
        (x, y)
        for y in range(0, image.height, step)
        for x in range(0, image.width, step)
        if wanted.intersects(shapely.box(x, y, x + step, y + step))
    ]

    starts = [(max(0, x - pad), max(0, y - pad)) for x, y in corners]
    tiles = (
        np.asarray(image.crop((left, top, min(image.width, x + step + pad), min(image.height, y + step + pad))))
        for (x, y), (left, top) in zip(corners, starts, strict=True)
    )
    with ThreadPoolExecutor(3) as pool:
        parts = list(pool.map(find_crowns, tiles, repeat(px)))

    crowns = []
    for (x, y), (left, top), part in zip(corners, starts, parts, strict=True):
        moved = (Crown(c.row + top, c.col + left, c.radius_m, c.rgb) for c in part)
        crowns += [c for c in moved if x <= c.col < x + step and y <= c.row < y + step]
    return [c for c in crowns if wanted.contains(shapely.Point(c.col, c.row))]


def estimated_height(radius_m: float) -> float:
    """Regla de andar por casa para un frutal: algo menos alto que ancho."""
    return 0.3 + 1.6 * radius_m


def believable(height_m: float, radius_m: float) -> bool:
    """Si una altura del LiDAR puede ser de una copa de ese ancho y no de otro año o del árbol de al lado."""
    slenderest = 3 if radius_m < LARGE else 6
    return height_m >= 1.5 and 0.8 * radius_m <= height_m <= slenderest * radius_m


def _heights(client: httpx.Client, p: ortho.Plan, xz: NDArray, radii: NDArray) -> NDArray:
    """Altura del LiDAR en cada copa: el máximo entre su centro y cuatro puntos de su borde."""
    around = np.array([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) * 0.7
    points = (xz[:, None] + around[None] * radii[:, None, None]).reshape(-1, 2)
    # El servicio cubre también Canarias en este mismo EPSG.
    e, n = to_utm(LocalFrame(*p.origin), VEGETATION, points)
    m = VEGETATION.cell
    grid = fetch_grid(client, VEGETATION, (e.min() - m, n.min() - m, e.max() + m, n.max() + m))
    return np.nan_to_num(grid.sample(e, n)).reshape(-1, len(around)).max(axis=1)


def detect(client: httpx.Client, photo: bytes, p: ortho.Plan, ring_xz: NDArray) -> list[Tree]:
    image = Image.open(io.BytesIO(photo)).convert("RGB")
    px = p.layout.size_m[0] / p.width
    corner = np.array([p.layout.x0, p.layout.z0])
    crowns = _by_tiles(image, px, shapely.Polygon((ring_xz - corner) / px))
    if not crowns:
        return []
    xz = corner + (np.array([[c.col, c.row] for c in crowns]) + 0.5) * px
    radii = np.array([c.radius_m for c in crowns])
    try:
        lidar = _heights(client, p, xz, radii)
    except (httpx.HTTPError, asc.RejillaInvalida) as err:
        raise TreesError(str(err)) from err
    trees = []
    for c, (x, z), h in zip(crowns, xz, lidar, strict=True):
        measured = believable(float(h), c.radius_m)
        height = float(h) if measured else estimated_height(c.radius_m)
        color = "#{:02x}{:02x}{:02x}".format(*c.rgb)
        trees.append(Tree(round(float(x), 2), round(float(z), 2), c.radius_m, round(height, 1), measured, color))
    return trees


def load(client: httpx.Client, parcel_id: int, p: ortho.Plan, ring_xz: NDArray) -> list[Tree]:
    key = cache.key_for(_VERSION, p.key, np.round(ring_xz, 2).tolist())
    try:
        return [Tree(**t) for t in json.loads(cache.path("trees", parcel_id, key).read_bytes())]
    except (OSError, ValueError, TypeError):
        pass  # no está o quedó dañado: se busca otra vez
    trees = detect(client, ortho.load(client, parcel_id, p), p, ring_xz)
    cache.write("trees", parcel_id, key, json.dumps([asdict(t) for t in trees]).encode())
    return trees
