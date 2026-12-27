import io
import math

import httpx
import numpy as np
import pytest
from PIL import Image
from pyproj import Transformer
from test_parcels import create, polygon
from test_terrain import FakeIgn

from terral import ortho
from terral.geo.frame import LocalFrame
from terral.ign.coverages import fetch_ortho, new_client
from terral.parcels import terrain_routes
from terral.terrain import to_utm

MENORCA = (4.05, 39.98)


def square(half, origin):
    return polygon([(-half, -half), (half, -half), (half, half), (-half, half)], origin)["coordinates"][0]


def photo(request):
    """Foto inventada: el rojo crece hacia el este y el verde hacia el norte, 1 nivel cada 2 m."""
    q = request.url.params
    w, s, e, n = map(float, q["BBOX"].split(","))
    width, height = int(q["WIDTH"]), int(q["HEIGHT"])
    ee = w + (np.arange(width) + 0.5) * (e - w) / width
    nn = n - (np.arange(height) + 0.5) * (n - s) / height
    rgb = np.zeros((height, width, 3), np.uint8)
    rgb[..., 0] = np.rint(wave(ee))[None, :]
    rgb[..., 1] = np.rint(wave(nn))[:, None]
    out = io.BytesIO()
    Image.fromarray(rgb).save(out, "PNG")  # sin pérdidas, para medir
    return out.getvalue()


def wave(metres):
    return 128 + 100 * np.sin(np.asarray(metres) * 2 * math.pi / 40)


@pytest.mark.parametrize("half", [60, 480], ids=["pequeña", "a trozos"])
def test_cada_pixel_sale_de_su_sitio(monkeypatch, half):
    """En Menorca, donde UTM está girado 4,6 grados. 480 m obliga a unir varios trozos."""
    monkeypatch.setattr(ortho, "fetch_ortho", lambda c, bbox, epsg, w, h: photo(
        httpx.Request("GET", "http://x", params={"BBOX": ",".join(map(str, bbox)), "WIDTH": w, "HEIGHT": h})
    ))
    p = ortho.plan(square(half, MENORCA), MENORCA)
    assert max(p.width, p.height) <= ortho.MAX_PX
    image = np.asarray(ortho.build(None, p), float)
    w, h = p.layout.size_m
    rng = np.random.default_rng(1)
    cols, rows = rng.integers(0, p.width, 400), rng.integers(0, p.height, 400)
    xz = np.column_stack([
        p.layout.x0 + (cols + 0.5) * w / p.width,
        p.layout.z0 + (rows + 0.5) * h / p.height,
    ])
    e, n = to_utm(LocalFrame(*MENORCA), p.coverage, xz)
    for channel, metres in ((0, e), (1, n)):
        error = image[rows, cols, channel] - wave(metres)
        assert np.abs(error).max() < 2  # redondeo del color y poco más: ningún píxel suelto fuera de sitio
        # Un desplazamiento daría un error proporcional a la pendiente de la onda; el redondeo, no.
        slope = (wave(metres + 0.01) - wave(metres - 0.01)) / 0.02
        shift, _ = np.linalg.lstsq(np.column_stack([slope, np.ones_like(slope)]), error)[0]
        assert abs(shift) < 0.02


def jpeg(request):
    q = request.url.params
    out = io.BytesIO()
    Image.new("RGB", (int(q["WIDTH"]), int(q["HEIGHT"])), (90, 120, 60)).save(out, "JPEG")
    return httpx.Response(200, content=out.getvalue())


def use(monkeypatch, on_photo):
    calls = []

    def handler(request):
        if "SUBSET" in request.url.params:
            return FakeIgn()(request)
        calls.append(request)
        return on_photo(request)

    monkeypatch.setattr(terrain_routes, "new_client", lambda: httpx.Client(transport=httpx.MockTransport(handler)))
    return calls


def test_se_sirve_y_se_guarda(api, monkeypatch, tmp_path):
    calls = use(monkeypatch, jpeg)
    url = f"/api/parcels/{create(api).json()['id']}"
    t = api.get(f"{url}/terrain").json()
    assert calls == []  # describir no descarga la foto
    r = api.get(f"{url}/ortho/{t['ortho']['key']}")
    assert Image.open(io.BytesIO(r.content)).size == (t["ortho"]["width"], t["ortho"]["height"])
    assert t["ortho"]["width"] == (t["cols"] - 1) * t["step"] / 0.25
    n = len(calls)
    assert api.get(f"{url}/ortho/{t['ortho']['key']}").content == r.content
    assert len(calls) == n
    assert api.get(f"{url}/ortho/otra").status_code == 404
    api.delete(url)
    assert list(tmp_path.glob("*/*.*")) == []


@pytest.mark.parametrize("answer", [httpx.Response(503), httpx.Response(200, text="<Error/>"),
                                    httpx.Response(200, content=b"\xff\xd8roto")])
def test_si_falla_no_guarda_nada(api, monkeypatch, tmp_path, answer):
    use(monkeypatch, lambda _: answer)
    url = f"/api/parcels/{create(api).json()['id']}"
    key = api.get(f"{url}/terrain").json()["ortho"]["key"]
    r = api.get(f"{url}/ortho/{key}")
    assert r.status_code == 502 and "foto" in r.json()["detail"]
    assert list(tmp_path.glob("ortho/*")) == []


def offset_m(ours: Image.Image, p: ortho.Plan, lonlat, client) -> tuple[float, float]:
    """Desplazamiento entre nuestra foto y la misma foto pedida en la proyección del mapa web (EPSG:3857)."""
    side, px = 60, 0.25
    k = 1 / math.cos(math.radians(lonlat[1]))  # 3857 estira las distancias
    to_web = Transformer.from_crs(4326, 3857, always_xy=True)
    x, y = to_web.transform(*lonlat)
    r, n = side * k / 2, round(side / px)
    raw = fetch_ortho(client, (x - r, y - r, x + r, y + r), 3857, n, n)
    theirs = np.asarray(Image.open(io.BytesIO(raw)).convert("L"), float)
    c = (np.arange(n) + 0.5) / n * 2 * r - r
    xx, yy = np.meshgrid(x + c, y - c)
    lon, lat = to_web.transform(xx.ravel(), yy.ravel(), direction="INVERSE")
    xz = LocalFrame(*p.origin).to_scene(np.column_stack([lon, lat]))
    w, h = p.layout.size_m
    grey = np.asarray(ours.convert("L"), float)
    best = (-2.0, 0, 0)
    reach = 8
    core = theirs[reach:-reach, reach:-reach]
    col = np.floor((xz[:, 0] - p.layout.x0) / w * p.width).astype(int).reshape(n, n)
    row = np.floor((xz[:, 1] - p.layout.z0) / h * p.height).astype(int).reshape(n, n)
    mine = grey[row, col]
    for dy in range(-reach, reach + 1):
        for dx in range(-reach, reach + 1):
            shifted = mine[reach + dy : n - reach + dy, reach + dx : n - reach + dx]
            best = max(best, (np.corrcoef(core.ravel(), shifted.ravel())[0, 1], dx, dy))
    assert best[0] > 0.8, f"no se parecen: {best}"
    return best[1] * px, best[2] * px


@pytest.mark.red
@pytest.mark.parametrize("origin", [(-3.544, 36.757), MENORCA, (-16.52, 28.36)],
                         ids=["Motril", "Menorca", "Tenerife"])
def test_en_vivo_coincide_con_el_mapa(origin):
    p = ortho.plan(square(250, origin), origin)
    with new_client() as c:
        image = ortho.build(c, p)
        for at in [(-200, -200), (200, 180), (0, 0)]:
            dx, dy = offset_m(image, p, LocalFrame(*origin).to_lonlat([at])[0], c)
            assert math.hypot(dx, dy) < 1, f"{at}: {dx}, {dy}"
            print(origin, at, dx, dy)
