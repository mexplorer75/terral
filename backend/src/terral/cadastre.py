"""Contorno de una parcela catastral (WFS INSPIRE de la Dirección General del Catastro).

Se pide en grados (EPSG:4258): en UTM 30 da centímetros, pero fuera de ese huso se desvía (1,4 m en Tenerife).
Los 6 decimales de los grados son unos 10 cm, por debajo de la precisión de la propia cartografía.
"""

from __future__ import annotations

from dataclasses import dataclass
from xml.etree import ElementTree

import httpx
from pyproj import Geod

URL = "https://ovc.catastro.meh.es/INSPIRE/wfsCP.aspx"

_GEOD = Geod(ellps="GRS80")


class CadastreError(RuntimeError):
    """El Catastro no ha contestado con algo que se entienda."""


@dataclass(frozen=True)
class Outline:
    ring: list[list[float]]  # [[lon, lat], ...] cerrado
    official_area_m2: float
    # Una parcela puede tener huecos o varios trozos: aquí solo va el borde del trozo mayor.
    partial: bool


def _ring(node: ElementTree.Element) -> list[list[float]]:
    values = [float(v) for v in (node.findtext(".//{*}posList") or "").split()]
    return [[lon, lat] for lat, lon in zip(values[::2], values[1::2], strict=True)]  # llega latitud, longitud


def _area(ring: list[list[float]]) -> float:
    return abs(_GEOD.polygon_area_perimeter(*zip(*ring, strict=True))[0])


def parse(raw: bytes) -> Outline | None:
    """``None`` si la parcela no existe."""
    try:
        root = ElementTree.fromstring(raw)
        if root.tag.endswith("ExceptionReport"):
            if "No se ha encontrado" in (root.findtext(".//{*}ExceptionText") or ""):
                return None
            raise CadastreError("el Catastro ha devuelto un error")
        rings = [r for r in map(_ring, root.findall(".//{*}exterior")) if len(r) >= 4]
        area = float(root.findtext(".//{*}areaValue") or 0)
    except (ElementTree.ParseError, ValueError) as e:
        raise CadastreError("respuesta ilegible del Catastro") from e
    if not rings:
        raise CadastreError("la parcela no trae contorno")
    partial = len(rings) > 1 or root.find(".//{*}interior") is not None
    return Outline(max(rings, key=_area), area, partial)


def fetch_outline(client: httpx.Client, ref: str) -> Outline | None:
    r = client.get(
        URL,
        params={
            "service": "wfs",
            "version": "2",
            "request": "getfeature",
            "STOREDQUERIE_ID": "GetParcel",  # así lo escribe el Catastro
            "refcat": ref,
            "srsname": "EPSG::4258",
        },
    )
    r.raise_for_status()
    return parse(r.content)
