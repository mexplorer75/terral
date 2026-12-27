import pytest
from fastapi.testclient import TestClient
from pyproj import Geod

from terral import db
from terral.app import app
from terral.geo.frame import LocalFrame

ORIGIN = (-3.52, 36.75)


def polygon(points, origin=ORIGIN):
    """Contorno a partir de metros (este, norte) alrededor de un punto."""
    ring = LocalFrame(*origin).to_lonlat([[x, -y] for x, y in points]).tolist()
    return {"type": "Polygon", "coordinates": [[*ring, ring[0]]]}


FIELD = [(-60, -40), (60, -40), (60, 40), (-60, 40)]


@pytest.fixture
def api(tmp_path, monkeypatch):
    monkeypatch.setenv("TERRAL_DATA_DIR", str(tmp_path))
    db.engine.cache_clear()
    with TestClient(app) as c:
        yield c
    db.engine().dispose()
    db.engine.cache_clear()


def create(api, points=FIELD, name="La Vega"):
    return api.post("/api/parcels", json={"name": name, "boundary": polygon(points)})


def test_crear_y_leer_conserva_vertices_y_medidas(api):
    r = create(api, name="  La Vega ")
    assert r.status_code == 201
    p = r.json()
    assert p["name"] == "La Vega"
    assert (p["length_m"], p["width_m"]) == pytest.approx((120, 80), abs=0.1)
    ring = polygon(FIELD)["coordinates"][0]
    area, _ = Geod(ellps="GRS80").polygon_area_perimeter(*zip(*ring, strict=True))
    assert p["area_m2"] == pytest.approx(abs(area), abs=0.2)
    assert p["perimeter_m"] == pytest.approx(400, abs=0.1)
    assert p["origin"] == pytest.approx(ORIGIN, abs=1e-6)
    saved = api.get(f"/api/parcels/{p['id']}").json()
    assert saved == p == api.get("/api/parcels").json()[0]
    moved = LocalFrame(*ORIGIN).to_scene(saved["boundary"]["coordinates"][0]) - LocalFrame(*ORIGIN).to_scene(ring)
    assert abs(moved).max() < 0.01


def test_editar_no_mueve_el_origen(api):
    p = create(api).json()
    r = api.patch(f"/api/parcels/{p['id']}", json={"boundary": polygon([(0, 0), (200, 0), (200, 90), (0, 90)])})
    assert r.status_code == 200
    assert r.json()["origin"] == p["origin"]
    assert r.json()["name"] == "La Vega"
    assert r.json()["area_m2"] == pytest.approx(18000, rel=1e-3)
    assert api.patch(f"/api/parcels/{p['id']}", json={"name": "Otra"}).json()["name"] == "Otra"


def test_borrar(api):
    url = f"/api/parcels/{create(api).json()['id']}"
    assert api.delete(url).status_code == 204
    assert api.get(url).status_code == api.delete(url).status_code == 404
    assert api.get("/api/parcels").json() == []


@pytest.mark.parametrize("points,message", [
    ([(0, 0), (100, 100), (100, 0), (0, 100)], "se cruza"),
    ([(0, 0), (5, 0), (5, 5)], "menos de"),
    ([(0, 0), (1200, 0), (1200, 50)], "de lado"),
    ([(0, 0), (50, 0)], "3 vértices"),
    ([(0, 0), (50, 0), (100, 0)], ""),
])
def test_contornos_que_no_valen(api, points, message):
    r = create(api, points)
    assert r.status_code == 422
    assert message in r.json()["detail"]
    assert api.get("/api/parcels").json() == []


def test_un_contorno_malo_no_estropea_el_guardado(api):
    p = create(api).json()
    bad = polygon([(0, 0), (100, 100), (100, 0), (0, 100)])
    assert api.patch(f"/api/parcels/{p['id']}", json={"name": "X", "boundary": bad}).status_code == 422
    assert api.get(f"/api/parcels/{p['id']}").json() == p


def test_fuera_de_espana_y_sin_nombre(api):
    paris = {"name": "París", "boundary": polygon(FIELD, (2.35, 48.85))}
    assert "España" in api.post("/api/parcels", json=paris).json()["detail"]
    assert create(api, name="   ").status_code == 422
