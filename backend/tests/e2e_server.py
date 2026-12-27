"""API para la prueba de recorrido (``web/e2e``), con una base de datos vacía y temporal.

Los servicios públicos se imitan: la prueba no depende de internet y siempre da lo mismo. Nada de esto se usa
fuera de las pruebas. Con ``TERRAL_E2E_REAL=1`` se consultan los de verdad.
"""

import io
import os
import re
import sys
import tempfile

import httpx
import numpy as np
import uvicorn
from PIL import Image
from pyproj import Transformer

os.environ["TERRAL_DATA_DIR"] = tempfile.mkdtemp(prefix="terral-e2e-")

from terral import places
from terral.app import app
from terral.ign import coverages
from terral.parcels import terrain_routes

TOWN = (-3.5179, 36.7474)
PARCEL = "18142A01800047"


def hills(e, n):
    return 150 + 0.12 * (e % 5000 - 2500) + 8 * np.sin(e / 40) * np.cos(n / 55)


def relief(q) -> httpx.Response:
    (w, e), (s, n) = (map(float, re.findall(r"-?[\d.]+", v[1:])) for v in q.get_list("SUBSET"))
    z = hills(*np.meshgrid(np.arange(w + 2.5, e, 5), np.arange(n - 2.5, s, -5)))
    head = f"ncols {z.shape[1]}\nnrows {z.shape[0]}\nxllcorner {w}\nyllcorner {s}\ncellsize 5\n"
    return httpx.Response(200, text=head + " ".join(f"{v:.2f}" for v in z.ravel()))


def photo(q) -> httpx.Response:
    """Cuadros de 10 m de dos verdes, con una franja ocre."""
    w, s, e, n = map(float, q["BBOX"].split(","))
    x = np.linspace(w, e, int(q["WIDTH"]), endpoint=False)
    y = np.linspace(n, s, int(q["HEIGHT"]), endpoint=False)
    board = (x[None, :] // 10 + y[:, None] // 10) % 2 == 0
    rgb = np.where(board[..., None], (92, 122, 66), (134, 150, 92)).astype(np.uint8)
    rgb[:, x % 60 < 6] = (196, 164, 118)
    out = io.BytesIO()
    Image.fromarray(rgb).save(out, "JPEG", quality=80)
    return httpx.Response(200, content=out.getvalue())


def outline() -> httpx.Response:
    to_utm = Transformer.from_crs(4258, 25830, always_xy=True)
    e, n = to_utm.transform(*TOWN)
    corners = [(-90, -60), (100, -50), (80, 70), (0, 40), (-80, 60), (-90, -60)]
    lonlat = [to_utm.transform(e + dx, n + dy, direction="INVERSE") for dx, dy in corners]
    points = " ".join(f"{lat:.6f} {lon:.6f}" for lon, lat in lonlat)
    return httpx.Response(200, text=(
        '<F xmlns:g="gml" xmlns:c="cp"><c:areaValue uom="m2">18000</c:areaValue><g:exterior><g:LinearRing>'
        f"<g:posList>{points}</g:posList></g:LinearRing></g:exterior></F>"
    ))


def public_services(request: httpx.Request) -> httpx.Response:
    url, q = str(request.url), request.url.params
    if "SUBSET" in q:
        return relief(q)
    if "BBOX" in q:
        return photo(q)
    if url.startswith(places.CATASTRO):
        lon, lat = TOWN
        return httpx.Response(200, text=(
            f"<c><xcen>{lon}</xcen><ycen>{lat}</ycen><ldt>Polígono 18 Parcela 47 PRUEBA</ldt></c>"
        ))
    if q.get("STOREDQUERIE_ID"):
        return outline()
    if url.startswith(f"{places.GEOCODER}/candidates"):
        if "motril" not in q["q"].casefold():
            return httpx.Response(200)
        return httpx.Response(200, json=[{
            "id": "1", "type": "poblacion", "address": "Motril, Motril", "muni": "Motril", "province": "Granada",
            "lat": 0, "lng": 0,
        }])
    if url.startswith(f"{places.GEOCODER}/find"):
        lon, lat = TOWN
        d = 0.0015
        return httpx.Response(200, json={
            "lng": lon, "lat": lat, "geom": f"LINESTRING({lon - d} {lat - d},{lon + d} {lat + d})",
        })
    return httpx.Response(404)


def fake_client(**_) -> httpx.Client:
    return httpx.Client(transport=coverages.SecondChance(httpx.MockTransport(public_services)))


if __name__ == "__main__":
    if not os.environ.get("TERRAL_E2E_REAL"):
        places.new_client = fake_client
        terrain_routes.new_client = fake_client
    uvicorn.run(app, port=int(sys.argv[1]), log_level="warning")
