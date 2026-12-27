"""Validación y medidas de un contorno. Las mismas reglas, para avisar antes, en ``web/src/parcels/draft.ts``."""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from pyproj import Geod
from shapely import Polygon

from terral.geo.frame import LocalFrame

MIN_AREA_M2 = 50
MAX_SIDE_M = 1000
MAX_VERTICES = 500
DECIMALS = 8  # alrededor de 1 mm
SPAIN = (-18.5, 27.3, 4.6, 44.0)  # zona con datos del IGN: oeste, sur, este, norte

_GEOD = Geod(ellps="GRS80")


class InvalidBoundary(ValueError):
    """El contorno no sirve como parcela. El mensaje se enseña al usuario."""


@dataclass(frozen=True)
class Measures:
    area_m2: float
    perimeter_m: float
    length_m: float
    width_m: float


def clean_ring(coordinates: list[list[list[float]]]) -> list[list[float]]:
    """Anillo exterior redondeado y cerrado, o ``InvalidBoundary``."""
    if len(coordinates) != 1:
        raise InvalidBoundary("El contorno tiene que ser un solo polígono, sin huecos")
    points: list[list[float]] = []
    for p in coordinates[0]:
        if len(p) < 2 or not all(math.isfinite(v) for v in p[:2]):
            raise InvalidBoundary("Hay un vértice sin coordenadas válidas")
        q = [round(p[0], DECIMALS), round(p[1], DECIMALS)]
        if not points or q != points[-1]:
            points.append(q)
    if len(points) > 1 and points[0] == points[-1]:
        points.pop()
    if len(points) < 3:
        raise InvalidBoundary("El contorno necesita al menos 3 vértices")
    if len(points) > MAX_VERTICES:
        raise InvalidBoundary(f"El contorno tiene más de {MAX_VERTICES} vértices")
    w, s, e, n = SPAIN
    if not all(w <= lon <= e and s <= lat <= n for lon, lat in points):
        raise InvalidBoundary("La parcela tiene que estar en España, donde hay datos del IGN")
    return [*points, points[0]]


def measure(ring: list[list[float]]) -> tuple[Measures, tuple[float, float]]:
    """Medidas sobre el elipsoide y centro ``(lon, lat)`` de un anillo limpio."""
    lon0, lat0 = np.mean(ring[:-1], axis=0)
    frame = LocalFrame(float(lon0), float(lat0))
    xz = frame.to_scene(ring)
    if max(np.ptp(xz, axis=0)) > MAX_SIDE_M:
        raise InvalidBoundary(f"La parcela pasa de {MAX_SIDE_M} m de lado")
    shape = Polygon(xz)
    if not shape.is_valid:
        raise InvalidBoundary("El contorno se cruza consigo mismo")
    lons, lats = zip(*ring, strict=True)
    area, perimeter = _GEOD.polygon_area_perimeter(lons, lats)
    area = abs(area)
    if area < MIN_AREA_M2:
        raise InvalidBoundary(f"La parcela tiene menos de {MIN_AREA_M2} m²")
    box = np.asarray(shape.minimum_rotated_rectangle.exterior.coords)
    sides = sorted(float(np.hypot(*(box[i + 1] - box[i]))) for i in (0, 1))
    center = frame.to_lonlat([[shape.centroid.x, shape.centroid.y]])[0]
    return (
        Measures(round(area, 1), round(perimeter, 1), round(sides[1], 1), round(sides[0], 1)),
        (round(float(center[0]), DECIMALS), round(float(center[1]), DECIMALS)),
    )
