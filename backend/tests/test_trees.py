"""El detector sobre fotos dibujadas, donde se sabe dónde está cada copa."""

import io

import httpx
import numpy as np
import pytest
from PIL import Image, ImageDraw
from test_ortho import square
from test_parcels import ORIGIN, create

from terral import cache, ortho, trees
from terral.geo.frame import LocalFrame
from terral.ign.coverages import new_client
from terral.parcels import terrain_routes

PX = 0.25
SOIL, GREEN, SHADOW, DARK = (190, 165, 130), (70, 90, 55), (45, 50, 60), (85, 72, 58)


def draw(discs, size=(320, 320), soil=SOIL):
    """``discs``: (x, y, radio, color) en metros."""
    big = Image.new("RGB", (size[0] * 4, size[1] * 4), soil)
    d = ImageDraw.Draw(big)
    for x, y, r, color in discs:
        k = 4 / PX
        d.ellipse([(x - r) * k, (y - r) * k, (x + r) * k, (y + r) * k], fill=color)
    return np.asarray(big.resize(size, Image.Resampling.BOX))


def found(image):
    return sorted((c.col * PX, c.row * PX, c.radius_m) for c in trees.find_crowns(image, PX))


@pytest.mark.parametrize("color", [GREEN, DARK], ids=["verde", "del tono del suelo"])
def test_cada_copa_en_su_sitio(color):
    want = [(10 + 10 * i, 12 + 9 * j, 2.0) for i in range(6) for j in range(6)]
    got = found(draw([(x, y, r, color) for x, y, r in want]))
    assert len(got) == len(want)
    for (x, y, r), (gx, gy, gr) in zip(sorted(want), got, strict=True):
        assert np.hypot(x - gx, y - gy) < 0.5
        assert 0.6 * r < gr < 1.4 * r


def test_la_sombra_no_es_otro_arbol():
    discs = [d for x in (15, 35, 55) for d in ((x + 2, 27, 2, SHADOW), (x, 30, 2.2, GREEN))]
    got = found(draw(discs))
    assert len(got) == 3
    assert all(abs(y - 30) < 0.8 for _, y, _ in got)


def test_un_sembrado_liso_no_tiene_arboles():
    field = draw([], soil=(75, 105, 60)).copy()
    field[:, 160:] = SOIL  # y su borde con la tierra tampoco
    noise = np.random.default_rng(1).normal(0, 3, field.shape)
    assert found(np.clip(field + noise, 0, 255).astype(np.uint8)) == []


def test_un_cultivo_en_hileras_no_son_arboles():
    rows = draw([]).copy()
    rows[np.arange(320) % 4 < 2] = GREEN  # una hilera por metro
    assert found(rows) == []


def test_altura_creible():
    assert trees.believable(4, 2.5)
    assert not trees.believable(0.3, 2.5)  # no había árbol cuando se midió
    assert not trees.believable(12, 0.6)  # es la del árbol de al lado


class Services:
    """Foto con copas en puntos conocidos de la escena y vegetación de 4 m."""

    def __init__(self, spots):
        self.spots, self.calls, self.down = spots, 0, False

    def install(self, monkeypatch):
        def build(client, p):
            self.calls += 1
            px = p.layout.size_m[0] / p.width
            discs = [((x - p.layout.x0) / px * PX, (z - p.layout.z0) / px * PX, 2, GREEN) for x, z in self.spots]
            return Image.fromarray(draw(discs, (p.width, p.height)))

        def handler(request):
            if self.down:
                return httpx.Response(500)
            (w, e), (s, n) = ((float(v) for v in q[2:-1].split(",")) for q in request.url.params.get_list("SUBSET"))
            cols, rows = round((e - w) / 2.5), round((n - s) / 2.5)
            head = f"ncols {cols}\nnrows {rows}\nxllcorner {w}\nyllcorner {s}\ncellsize 2.5\n"
            return httpx.Response(200, text=head + "4 " * (cols * rows))

        monkeypatch.setattr(ortho, "build", build)
        monkeypatch.setattr(
            terrain_routes, "new_client", lambda **_: httpx.Client(transport=httpx.MockTransport(handler))
        )


INSIDE = [(-20.0, -20.0), (0.0, 5.0), (22.0, 14.0)]


@pytest.fixture
def services(monkeypatch):
    s = Services([*INSIDE, (45.0, 0.0)])  # el último queda fuera de la linde
    s.install(monkeypatch)
    return s


FIELD = [(-32, -32), (32, -32), (32, 32), (-32, 32)]


def test_api_devuelve_solo_los_de_dentro(api, services):
    p = create(api, FIELD).json()
    shift = LocalFrame(*p["origin"]).to_scene([ORIGIN])[0]  # el origen lo elige el servidor
    services.spots = [(x + shift[0], z + shift[1]) for x, z in services.spots]
    r = api.get(f"/api/parcels/{p['id']}/trees")
    assert r.status_code == 200
    got = sorted((t["x"], t["z"]) for t in r.json()["trees"])
    assert np.allclose(got, sorted(services.spots[:3]), atol=0.6)
    assert all(t["measured"] and t["height_m"] == 4 for t in r.json()["trees"])
    api.get(f"/api/parcels/{p['id']}/trees")
    assert services.calls == 1  # la segunda vez sale de disco
    api.delete(f"/api/parcels/{p['id']}")
    assert not cache._files("trees", p["id"])


def test_si_falla_el_ign_se_puede_reintentar(api, services):
    p = create(api, FIELD).json()
    services.down = True
    assert api.get(f"/api/parcels/{p['id']}/trees").status_code == 502
    services.down = False
    assert api.get(f"/api/parcels/{p['id']}/trees").status_code == 200


TREE = {"x": 1.5, "z": -2.0, "radius_m": 2.0, "height_m": 4.0, "color": "#405030"}
EDITS = [
    {"id": "a", "origin": [0.0, 5.0], "tree": None},
    {"id": "b", "origin": [22.0, 14.0], "tree": TREE},
    {"id": "c", "origin": None, "tree": TREE},
]


def test_las_correcciones_sobreviven_a_otra_busqueda(api, services):
    p = create(api, FIELD).json()
    url = f"/api/parcels/{p['id']}/trees"
    assert api.get(url).json()["edits"] == []
    assert api.put(f"{url}/edits", json={"edits": EDITS}).status_code == 204
    cache.forget(p["id"])
    r = api.get(url).json()
    assert r["edits"] == EDITS
    assert len(r["trees"]) == 3  # lo detectado se da entero
    assert api.put(f"{url}/edits", json={"edits": []}).status_code == 204
    assert api.get(url).json()["edits"] == []


def test_una_parcela_nueva_no_hereda_correcciones(api, services):
    p = create(api, FIELD).json()
    api.put(f"/api/parcels/{p['id']}/trees/edits", json={"edits": EDITS})
    assert api.delete(f"/api/parcels/{p['id']}").status_code == 204
    again = create(api, FIELD).json()
    assert again["id"] == p["id"]
    assert api.get(f"/api/parcels/{again['id']}/trees").json()["edits"] == []


@pytest.mark.parametrize(
    "edits",
    [
        [EDITS[0], EDITS[0]],
        [{"id": "a", "origin": None, "tree": None}],
        [{"id": "a", "origin": None, "tree": TREE | {"radius_m": 0}}],
        [{"id": "a", "origin": None, "tree": TREE | {"height_m": 400}}],
        [{"id": "a", "origin": None, "tree": TREE | {"color": "red"}}],
        [{"id": "a", "origin": None, "tree": TREE | {"x": 1e9}}],
    ],
    ids=["repetida", "vacía", "sin ancho", "altísimo", "color", "lejos"],
)
def test_no_guarda_correcciones_absurdas(api, edits):
    p = create(api, FIELD).json()
    assert api.put(f"/api/parcels/{p['id']}/trees/edits", json={"edits": edits}).status_code == 422
    assert api.put("/api/parcels/999/trees/edits", json={"edits": []}).status_code == 404


@pytest.mark.red
def test_olivar_de_verdad():
    """80 × 80 m de olivar en Jaén: contados a ojo en la foto hay unos 130 olivos."""
    origin = (-4.45, 37.62)
    ring = square(40, origin)
    p = ortho.plan(ring, origin)
    out = io.BytesIO()
    with new_client() as c:
        ortho.build(c, p).save(out, "JPEG", quality=ortho.QUALITY)
        found = trees.detect(c, out.getvalue(), p, LocalFrame(*origin).to_scene(ring))
    assert 110 < len(found) < 150
    assert 0.3 < np.mean([t.measured for t in found])
