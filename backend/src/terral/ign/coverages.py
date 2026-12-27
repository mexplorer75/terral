"""Qué se pide al IGN y cómo. Servicios comprobados en vivo en diciembre de 2026."""

from __future__ import annotations

import math
from dataclasses import dataclass

import httpx

from terral.ign import asc

BBox = tuple[float, float, float, float]  # oeste, sur, este, norte, en metros del EPSG

USER_AGENT = "geodata-client/1.0"

ORTHO_URL = "https://www.ign.es/wms-inspire/pnoa-ma"
ORTHO_MAX_PX = 4096  # MaxWidth / MaxHeight del WMS


class OrthoError(RuntimeError):
    """El WMS no ha devuelto una imagen."""


@dataclass(frozen=True)
class Coverage:
    url: str
    id: str
    epsg: int
    cell: float
    offset: float = 0.0  # dónde empieza la malla, en metros respecto a los múltiplos de ``cell``


_MDT = "https://servicios.idee.es/wcs-inspire/mdt"
_MDS = "https://wcs-mds.idee.es/mds"

TERRAIN = Coverage(_MDT, "Elevacion25830_5", 25830, 5.0)
TERRAIN_CANARIAS = Coverage(_MDT, "Elevacion4083_5", 4083, 5.0, offset=2.5)
# Su celda real mide 2,502 m: al pedirla a 2,5 el IGN toma la vecina más próxima (hasta ~1,3 m de error).
# Altura de la vegetación sobre el suelo, LiDAR de 1.ª cobertura: puede ser más antigua que la ortofoto.
VEGETATION = Coverage(_MDS, "mdsn_v025", 25830, 2.5)


def terrain_for(lat: float) -> Coverage:
    return TERRAIN_CANARIAS if lat < 30 else TERRAIN


def snap(bbox: BBox, coverage: Coverage) -> BBox:
    """Agranda la caja hasta los bordes de celda: fuera de ellos el IGN desplaza el relieve sin avisar."""
    cell, o = coverage.cell, coverage.offset
    w, s, e, n = bbox
    if not (w < e and s < n):
        raise ValueError("Caja vacía: hace falta oeste < este y sur < norte")
    return (
        math.floor((w - o) / cell) * cell + o,
        math.floor((s - o) / cell) * cell + o,
        math.ceil((e - o) / cell) * cell + o,
        math.ceil((n - o) / cell) * cell + o,
    )


def fetch_grid(client: httpx.Client, coverage: Coverage, bbox: BBox) -> asc.Grid:
    w, s, e, n = snap(bbox, coverage)
    r = client.get(
        coverage.url,
        params=[
            ("SERVICE", "WCS"),
            ("VERSION", "2.0.1"),
            ("REQUEST", "GetCoverage"),
            ("CoverageId", coverage.id),
            ("SUBSET", f"x({w},{e})"),
            ("SUBSET", f"y({s},{n})"),
            ("FORMAT", "application/asc"),
        ],
    )
    r.raise_for_status()
    return asc.parse(r.content, coverage.epsg)


def fetch_ortho(client: httpx.Client, bbox: BBox, epsg: int, width: int, height: int) -> bytes:
    """JPEG de la ortofoto PNOA de exactamente esa caja."""
    if not (0 < width <= ORTHO_MAX_PX and 0 < height <= ORTHO_MAX_PX):
        raise ValueError(f"El WMS sirve hasta {ORTHO_MAX_PX} px de lado; hay que pedir teselas")
    r = client.get(
        ORTHO_URL,
        params={
            "SERVICE": "WMS",
            "VERSION": "1.3.0",
            "REQUEST": "GetMap",
            "LAYERS": "OI.OrthoimageCoverage",
            "STYLES": "",
            "CRS": f"EPSG:{epsg}",
            "BBOX": ",".join(map(str, bbox)),
            "WIDTH": width,
            "HEIGHT": height,
            "FORMAT": "image/jpeg",
        },
    )
    r.raise_for_status()
    # El WMS contesta 200 con un XML cuando algo va mal.
    if not r.content.startswith(b"\xff\xd8"):
        raise OrthoError(f"El WMS no ha devuelto una imagen: {r.text[:200]!r}")
    return r.content


class SecondChance(httpx.BaseTransport):
    """Repite una vez lo que se corta, se cuelga o da un error pasajero: a estos servicios les pasa a menudo."""

    def __init__(self, inner: httpx.BaseTransport) -> None:
        self.inner = inner

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        try:
            response = self.inner.handle_request(request)
        except httpx.TransportError:
            return self.inner.handle_request(request)
        if response.status_code not in (502, 503, 504):
            return response
        response.close()
        return self.inner.handle_request(request)

    def close(self) -> None:
        self.inner.close()


def new_client(read_timeout: float = 20) -> httpx.Client:
    return httpx.Client(
        headers={"User-Agent": USER_AGENT},
        timeout=httpx.Timeout(read_timeout, connect=8),
        follow_redirects=True,
        transport=SecondChance(httpx.HTTPTransport()),
    )
