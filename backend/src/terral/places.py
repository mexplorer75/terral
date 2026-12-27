"""Buscador de lugares: coordenadas, referencia catastral y, para lo demás, CartoCiudad (IGN).

Dos pasos, como CartoCiudad: buscar da sugerencias y muchas llegan sin posición; localizar la consigue
cuando se elige una. Lo que se escribe se envía a esos servicios públicos.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterator
from typing import Annotated, Literal
from xml.etree import ElementTree

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from terral.cadastre import CadastreError, fetch_outline
from terral.ign.coverages import new_client
from terral.parcels.geometry import SPAIN, InvalidBoundary, clean_ring, measure
from terral.parcels.models import Boundary

GEOCODER = "https://www.cartociudad.es/geocoder/api/geocoder"
CATASTRO = "https://ovc.catastro.meh.es/ovcservweb/OVCSWLocalizacionRC/OVCCoordenadas.asmx/Consulta_CPMRC"
MAX_RESULTS = 6

KINDS = {
    "poblacion": "Población",
    "Municipio": "Municipio",
    "provincia": "Provincia",
    "comunidad autonoma": "Comunidad autónoma",
    "callejero": "Vía",
    "carretera": "Carretera",
    "portal": "Dirección",
    "toponimo": "Paraje",
    "Codpost": "Código postal",
}


class Position(BaseModel):
    lon: float
    lat: float
    bbox: tuple[float, float, float, float] | None = None  # oeste, sur, este, norte


class Place(BaseModel):
    label: str
    detail: str
    # Con posición se puede ir directamente; sin ella hay que localizar con ``id`` y ``type``.
    position: Position | None = None
    id: str | None = None
    type: str | None = None
    cadastre: str | None = None  # referencia de 14 caracteres: se puede pedir su contorno


class ParcelOutline(BaseModel):
    boundary: Boundary
    official_area_m2: float
    partial: bool


class PlacesDown(RuntimeError):
    """El servicio público no ha contestado como debe."""


# ------------------------------------------------------------------ coordenadas
_NUMBER = r"[-+]?\d{1,3}(?:[.,]\d+)?"
_ANGLE = rf"({_NUMBER})\s*°?\s*(?:(\d{{1,2}})\s*['′]\s*(?:(\d{{1,2}}(?:[.,]\d+)?)\s*(?:\"|″|''))?)?\s*([NSEOW])?"
_PAIR = re.compile(rf"{_ANGLE}\s*[,;\s]\s*{_ANGLE}", re.IGNORECASE)


def parse_coordinates(text: str) -> tuple[float, float] | None:
    """``(lon, lat)`` si el texto son coordenadas de España, en cualquier orden. En España no se confunden."""
    m = _PAIR.fullmatch(text.strip())
    if not m:
        return None
    values = []
    for degrees, minutes, seconds, side in (m.groups()[:4], m.groups()[4:]):
        v = float(degrees.replace(",", "."))
        size = abs(v) + float(minutes or 0) / 60 + float((seconds or "0").replace(",", ".")) / 3600
        negative = degrees.startswith("-") or (side or "").upper() in ("S", "O", "W")
        values.append(-size if negative else size)
    w, s, e, n = SPAIN
    for lat, lon in (values, values[::-1]):
        if w <= lon <= e and s <= lat <= n:
            return lon, lat
    return None


# ------------------------------------------------------------------ Catastro
_CADASTRE = re.compile(r"(\d{5}[A-Z]\d{8}|\d{7}[A-Z]{2}\d{4}[A-Z])(\d{4}([A-Z]{2})?)?")


def parse_cadastre(text: str) -> str | None:
    """Los 14 caracteres de la parcela si el texto es una referencia catastral (14, 18 o 20)."""
    m = _CADASTRE.fullmatch(re.sub(r"[\s-]", "", text).upper())
    return m[1] if m else None


def find_cadastre(client: httpx.Client, ref: str) -> list[Place]:
    r = client.get(CATASTRO, params={"Provincia": "", "Municipio": "", "SRS": "EPSG:4258", "RC": ref})
    r.raise_for_status()
    try:
        root = ElementTree.fromstring(r.content)
    except ElementTree.ParseError as e:
        raise PlacesDown("respuesta ilegible del Catastro") from e
    lon, lat = root.findtext(".//{*}xcen"), root.findtext(".//{*}ycen")
    if not lon or not lat:
        return []  # la referencia no existe
    where = " ".join((root.findtext(".//{*}ldt") or "").split())
    position = Position(lon=float(lon), lat=float(lat))
    return [Place(label=where or ref, detail=f"Catastro, {ref}", position=position, cadastre=ref)]


# ------------------------------------------------------------------ CartoCiudad
_FILLER = {"de", "del", "la", "las", "el", "los", "y", "a", "en"}


def _words(text: str) -> list[str]:
    plain = unicodedata.normalize("NFD", text.casefold())
    plain = "".join(c for c in plain if not unicodedata.combining(c))
    return [w for w in re.findall(r"\w+", plain) if w not in _FILLER]


def rank(query: str, candidates: list[dict]) -> list[dict]:
    """Delante, lo que contiene todo lo escrito.

    CartoCiudad pone «Calle Nueva 13, Lapuebla de Labarca» por delante cuando se pide «Calle Nueva 5, Motril».
    """
    wanted = _words(query)

    def missing(c: dict) -> int:
        have = _words(" ".join(str(c.get(k) or "") for k in ("address", "muni", "province", "postalCode")))
        lost = sum(w not in have for w in wanted[:-1])
        # La última palabra puede estar a medio escribir; un número, no.
        last = wanted[-1] if wanted else ""
        found = last in have if last.isdigit() else any(h.startswith(last) for h in have)
        return lost + (not found)

    scored = [(missing(c), c) for c in candidates]
    best = min((n for n, _ in scored), default=0)
    return [c for n, c in sorted(scored, key=lambda x: x[0]) if best > 0 or n == 0]


def _place(c: dict) -> Place:
    kind, muni = c["type"], c.get("muni") or ""
    label = c["address"].split(",")[0].removesuffix(f"({muni})").strip()
    if label.isupper():
        label = label.title()
    area = [p for p in dict.fromkeys((muni, c.get("province"))) if p and p != label]
    lon, lat = c.get("lng") or 0, c.get("lat") or 0  # 0,0 quiere decir «sin posición»
    return Place(
        label=label,
        detail=", ".join([KINDS.get(kind, "Lugar"), *area]),
        position=Position(lon=lon, lat=lat) if lon and lat else None,
        id=c["id"],
        type=kind,
    )


def _json(r: httpx.Response):
    r.raise_for_status()
    if not r.content.strip():  # sin resultados responde vacío
        return None
    try:
        return r.json()
    except ValueError as e:
        raise PlacesDown("respuesta ilegible de CartoCiudad") from e


def find_places(client: httpx.Client, query: str) -> list[Place]:
    found = _json(client.get(f"{GEOCODER}/candidates", params={"q": query, "limit": 15})) or []
    return [_place(c) for c in rank(query, found)[:MAX_RESULTS]]


def _bbox(wkt: str) -> tuple[float, float, float, float] | None:
    pairs = [(float(x), float(y)) for x, y in re.findall(r"(-?\d+\.?\d*) (-?\d+\.?\d*)", wkt)]
    if len(pairs) < 2:
        return None
    lons, lats = zip(*pairs, strict=True)
    return min(lons), min(lats), max(lons), max(lats)


def locate(client: httpx.Client, place_id: str, kind: str, label: str) -> Position | None:
    found = _json(client.get(f"{GEOCODER}/find", params={"id": place_id, "type": kind, "q": label}))
    if not found or not found.get("lat") or not found.get("lng"):
        return None
    return Position(lon=found["lng"], lat=found["lat"], bbox=_bbox(found.get("geom") or ""))


# ------------------------------------------------------------------ API
router = APIRouter(prefix="/api/places", tags=["lugares"])


def client() -> Iterator[httpx.Client]:
    # Suelen contestar en medio segundo; si no, están colgados y compensa repetir pronto.
    with new_client(read_timeout=8) as c:
        try:
            yield c
        except (httpx.HTTPError, PlacesDown, CadastreError) as e:
            raise HTTPException(502, "El servicio de búsqueda no responde ahora. Vuelve a intentarlo.") from e


Client = Annotated[httpx.Client, Depends(client, scope="function")]


@router.get("")
def search(q: Annotated[str, Query(min_length=2, max_length=120)], c: Client) -> list[Place]:
    if point := parse_coordinates(q):
        lon, lat = point
        text = f"{lat:.5f}, {lon:.5f}"
        return [Place(label=text, detail="Coordenadas", position=Position(lon=lon, lat=lat))]
    if ref := parse_cadastre(q):
        return find_cadastre(c, ref)
    return find_places(c, q)


@router.get("/locate")
def locate_place(
    id: str,
    type: Literal[tuple(KINDS)],
    label: Annotated[str, Query(max_length=200)],
    c: Client,
) -> Position:
    position = locate(c, id, type, label)
    if position is None:
        raise HTTPException(404, "Ese lugar no tiene posición en el mapa. Prueba con otro resultado.")
    return position


@router.get("/outline")
def outline(ref: Annotated[str, Query(max_length=30)], c: Client) -> ParcelOutline:
    code = parse_cadastre(ref)
    if code is None:
        raise HTTPException(422, "Eso no es una referencia catastral")
    found = fetch_outline(c, code)
    if found is None:
        raise HTTPException(404, "El Catastro no tiene el contorno de esa parcela.")
    try:
        ring = clean_ring([found.ring])
        measure(ring)
    except InvalidBoundary as e:
        raise HTTPException(422, f"El contorno del Catastro no se puede usar. {e}.") from e
    return ParcelOutline(
        boundary=Boundary(coordinates=[ring]),
        official_area_m2=found.official_area_m2,
        partial=found.partial,
    )
