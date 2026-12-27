import pytest
from test_parcels import create

ROAD = {"kind": "camino", "id": "a", "points": [[0, 0], [30, 5]], "width_m": 4, "surface": "tierra"}
POND = {"kind": "balsa", "id": "b", "points": [[0, 0], [20, 0], [20, 20]], "height_m": 0.6, "edge": "lamina"}
HUT = {
    "kind": "caseta",
    "id": "c",
    "x": 5,
    "z": -4,
    "width_m": 4,
    "length_m": 6,
    "height_m": 2.6,
    "angle_deg": 30,
    "roof": "teja",
}
FENCE = {"kind": "valla", "id": "d", "points": [[0, 0], [9, 9]], "closed": False, "height_m": 2}

TERRACE = {
    "kind": "bancal",
    "id": "e",
    "points": [[0, 0], [30, 0]],
    "edge": "muro",
    "height_m": None,
}


@pytest.fixture
def url(api):
    return f"/api/parcels/{create(api).json()['id']}/farm"


def test_guarda_y_devuelve_lo_mismo(api, url):
    assert api.get(url).json() == {"items": []}
    items = [ROAD, POND, HUT, FENCE, TERRACE]
    assert api.put(url, json={"items": items}).status_code == 204
    assert api.get(url).json() == {"items": items}
    assert api.put(url, json={"items": [HUT]}).status_code == 204
    assert api.get(url).json() == {"items": [HUT]}


def test_una_parcela_nueva_no_hereda_la_finca(api, url):
    api.put(url, json={"items": [ROAD]})
    assert api.delete(url.removesuffix("/farm")).status_code == 204
    assert api.get(url).status_code == 404
    assert f"/api/parcels/{create(api).json()['id']}/farm" == url  # SQLite repite el número
    assert api.get(url).json() == {"items": []}


@pytest.mark.parametrize(
    "bad",
    [
        [ROAD, FENCE | {"id": "a"}],
        [ROAD | {"points": [[0, 0]]}],
        [ROAD | {"width_m": 0}],
        [ROAD | {"points": [[0, 0], [1e9, 0]]}],
        [ROAD | {"kind": "autopista"}],
        [POND | {"points": [[0, 0], [20, 20], [20, 0], [0, 20]]}],
        [POND | {"points": [[0, 0], [10, 0], [20, 0]]}],
        [TERRACE | {"points": [[0, 0]]}],
        [TERRACE | {"height_m": 0}],
        [HUT | {"roof": "paja"}],
        [HUT | {"height_m": 90}],
    ],
    ids=[
        "repetido",
        "un punto",
        "sin ancho",
        "lejos",
        "tipo",
        "balsa cruzada",
        "balsa sin área",
        "bancal de un punto",
        "muro sin alto",
        "tejado",
        "alta",
    ],
)
def test_no_guarda_absurdos_y_conserva_lo_anterior(api, url, bad):
    api.put(url, json={"items": [HUT]})
    assert api.put(url, json={"items": bad}).status_code == 422
    assert api.get(url).json() == {"items": [HUT]}
