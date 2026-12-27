import re

import httpx
import numpy as np
import pytest
from pyproj import Transformer
from test_parcels import create, polygon

from terral import terrain
from terral.geo.frame import LocalFrame
from terral.ign import asc
from terral.ign.coverages import fetch_grid, new_client, terrain_for
from terral.parcels import terrain_routes

ORIGIN = (-3.52, 36.75)


def plane(e, n):
    """Ladera inventada para las pruebas: sube un 10 % al este y un 5 % al norte."""
    return 100 + 0.10 * (e - 453_000) + 0.05 * (n - 4_067_000)


class FakeIgn:
    """Responde como el WCS, con la caja que se le pida."""

    def __init__(self, hole=False, crop=0):
        self.calls, self.hole, self.crop = 0, hole, crop

    def __call__(self, request):
        self.calls += 1
        (w, e), (s, n) = (
            map(float, re.findall(r"-?[\d.]+", v[1:])) for v in request.url.params.get_list("SUBSET")
        )
        e -= self.crop
        ee, nn = np.meshgrid(np.arange(w + 2.5, e, 5), np.arange(n - 2.5, s, -5))
        z = plane(ee, nn)
        if self.hole:
            z[z.shape[0] // 2, z.shape[1] // 2] = -9999
        head = f"ncols {z.shape[1]}\nnrows {z.shape[0]}\nxllcorner {w}\nyllcorner {s}\ncellsize 5\n"
        return httpx.Response(200, text=head + " ".join(f"{v:.3f}" for v in z.ravel()))


def use(monkeypatch, handler):
    monkeypatch.setattr(terrain_routes, "new_client", lambda: httpx.Client(transport=httpx.MockTransport(handler)))
    return handler


def test_cada_punto_tiene_la_altura_de_su_sitio(api, monkeypatch):
    use(monkeypatch, FakeIgn())
    p = create(api).json()
    t = api.get(f"/api/parcels/{p['id']}/terrain").json()
    y = np.frombuffer(api.get(f"/api/parcels/{p['id']}/terrain/{t['key']}").content, "<f4")
    y = y.reshape(t["rows"], t["cols"])
    to_utm = Transformer.from_crs(4258, 25830, always_xy=True)
    for row, col in [(0, 0), (0, t["cols"] - 1), (t["rows"] - 1, 0), (20, 7)]:
        xz = [[t["x0"] + col * t["step"], t["z0"] + row * t["step"]]]
        lon, lat = LocalFrame(*p["origin"]).to_lonlat(xz)[0]
        assert y[row, col] == pytest.approx(plane(*to_utm.transform(lon, lat)), abs=0.01)
    assert t["missing"] == 0
    # El contorno mide 120 x 80 m: 12 m de subida al este más 4 al norte.
    assert t["relief"]["highest_m"] - t["relief"]["lowest_m"] == pytest.approx(16, abs=0.3)
    assert t["relief"]["slope_pct"] == pytest.approx(np.hypot(10, 5), abs=0.2)


def test_cubre_la_parcela_con_margen_y_no_se_desplaza_al_editar():
    a = terrain.layout_for(np.array([[-60.0, -40], [60, 40]]))
    assert a.x[0] <= -110 and a.x[-1] >= 110 and a.z[0] <= -90 and a.z[-1] >= 90
    b = terrain.layout_for(np.array([[-61.3, -40], [77.7, 40]]))
    assert (b.x0 % terrain.STEP, b.z0 % terrain.STEP) == (0, 0)


def test_se_descarga_una_vez_por_contorno(api, monkeypatch, tmp_path):
    ign = use(monkeypatch, FakeIgn())
    url = f"/api/parcels/{create(api).json()['id']}"
    key = api.get(f"{url}/terrain").json()["key"]
    assert api.get(f"{url}/terrain").json()["key"] == key
    api.patch(url, json={"name": "Otro nombre"})
    api.get(f"{url}/terrain")
    assert ign.calls == 1
    api.patch(url, json={"boundary": polygon([(-60, -40), (90, -40), (60, 40), (-60, 40)])})
    assert api.get(f"{url}/terrain").json()["key"] != key
    assert api.get(f"{url}/terrain/{key}").status_code == 404
    assert ign.calls == 2
    assert len(list(tmp_path.glob("terrain/*"))) == 1  # el anterior ya no está
    api.delete(url)
    assert list(tmp_path.glob("terrain/*")) == []


def test_un_fichero_danado_se_vuelve_a_descargar(api, monkeypatch, tmp_path):
    ign = use(monkeypatch, FakeIgn())
    url = f"/api/parcels/{create(api).json()['id']}/terrain"
    api.get(url)
    next(tmp_path.glob("terrain/*.npy")).write_bytes(b"")
    assert api.get(url).status_code == 200
    assert ign.calls == 2


@pytest.mark.parametrize("ign", [FakeIgn(hole=True), FakeIgn(crop=100)], ids=["hueco", "recortado"])
def test_lo_que_falta_no_se_inventa(api, monkeypatch, ign):
    use(monkeypatch, ign)
    url = f"/api/parcels/{create(api).json()['id']}/terrain"
    t = api.get(url).json()
    y = np.frombuffer(api.get(f"{url}/{t['key']}").content, "<f4")
    assert t["missing"] == np.isnan(y).sum() > 0
    assert t["relief"] is None


@pytest.mark.parametrize("answer", [
    httpx.Response(503),
    httpx.Response(200, text="<ows:ExceptionReport/>"),
])
def test_si_el_ign_falla_lo_dice_y_no_guarda_nada(api, monkeypatch, tmp_path, answer):
    use(monkeypatch, lambda _: answer)
    r = api.get(f"/api/parcels/{create(api).json()['id']}/terrain")
    assert r.status_code == 502
    assert "IGN" in r.json()["detail"]
    assert list(tmp_path.glob("terrain/*")) == []


def test_parcela_que_no_existe(api):
    assert api.get("/api/parcels/99/terrain").status_code == 404


@pytest.mark.red
@pytest.mark.parametrize("origin", [(-3.544, 36.757), (4.05, 39.98), (-16.52, 28.36)],
                         ids=["Motril", "Menorca", "Tenerife"])
def test_en_vivo_coincide_con_el_mdt(origin, tmp_path, monkeypatch):
    """Pide el MDT por otro camino (el EPSG oficial y una caja pequeña) y compara tres puntos."""
    monkeypatch.setenv("TERRAL_DATA_DIR", str(tmp_path))
    ring = LocalFrame(*origin).to_lonlat([[-80, -80], [80, -80], [80, 80], [-80, 80], [-80, -80]]).tolist()
    cov = terrain_for(origin[1])
    to_utm = Transformer.from_crs({4083: 4081, 25830: 4258}[cov.epsg], cov.epsg, always_xy=True)
    with new_client() as c:
        t = terrain.load(c, 1, ring, origin)
        assert np.isfinite(t.y).all()
        for row, col in [(3, 5), (50, 40), (t.layout.rows - 4, t.layout.cols - 6)]:
            lonlat = LocalFrame(*origin).to_lonlat([[t.layout.x[col], t.layout.z[row]]])[0]
            e, n = to_utm.transform(*lonlat)
            small: asc.Grid = fetch_grid(c, cov, (e - 12, n - 12, e + 12, n + 12))
            assert t.y[row, col] == pytest.approx(float(small.sample(e, n)), abs=0.02)
