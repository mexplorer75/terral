import httpx
import numpy as np
import pytest

from terral.ign import asc, coverages

ASC = b"""--wcs\r\nContent-Type: application/asc\r\n\r\nncols 2\nnrows 2
xllcorner 100.0\nyllcorner 200.0\ncellsize 5.0\n 1.5 2.5\n 3.5 4.5\n--wcs--"""


def test_lee_decimales_y_bordes():
    g = asc.parse(ASC, 25830)
    assert g.z.tolist() == [[1.5, 2.5], [3.5, 4.5]]
    assert g.bbox == (100, 200, 110, 210)


def test_el_valor_esta_en_el_centro_de_la_celda():
    g = asc.parse(ASC, 25830)
    assert g.sample(102.5, 207.5) == pytest.approx(1.5)  # centro de la celda noroeste
    assert g.sample(105, 205) == pytest.approx(3.0)  # media de las cuatro
    assert g.sample(0, 999) == pytest.approx(1.5)  # fuera: borde


def test_cabecera_con_dx_dy():
    g = asc.parse(ASC.replace(b"cellsize 5.0", b"dx 5.0\ndy 4.0"), 25830)
    assert (g.dx, g.dy, g.north) == (5, 4, 208)


def test_sin_dato_no_es_una_altura():
    raw = ASC.replace(b"cellsize 5.0", b"cellsize 5.0\nNODATA_value -9999").replace(b"1.5", b"-9999")
    g = asc.parse(raw, 25830)
    assert np.isnan(g.z[0, 0])


@pytest.mark.parametrize("raw", [b"<ows:ExceptionReport/>", b"ncols 2\nnrows 2\n1 2 3"])
def test_respuesta_invalida(raw):
    with pytest.raises(asc.RejillaInvalida):
        asc.parse(raw, 25830)


def test_pide_asc_alineado_a_la_malla():
    seen = {}

    def handler(request):
        seen["subset"] = request.url.params.get_list("SUBSET")
        seen["format"] = request.url.params["FORMAT"]
        return httpx.Response(200, content=ASC)

    with httpx.Client(transport=httpx.MockTransport(handler)) as c:
        coverages.fetch_grid(c, coverages.TERRAIN, (101.2, 203, 108, 207))
    assert seen == {"subset": ["x(100.0,110.0)", "y(200.0,210.0)"], "format": "application/asc"}


def test_la_malla_de_canarias_empieza_a_mitad_de_celda():
    assert coverages.snap((101, 203, 108, 207), coverages.TERRAIN_CANARIAS) == (97.5, 202.5, 112.5, 207.5)


def test_el_wms_puede_fallar_con_un_200():
    with httpx.Client(transport=httpx.MockTransport(lambda _: httpx.Response(200, text="<Error/>"))) as c:
        with pytest.raises(RuntimeError):
            coverages.fetch_ortho(c, (0, 0, 1, 1), 25830, 10, 10)


@pytest.mark.parametrize("first", [httpx.ReadTimeout("colgado"), httpx.Response(503)], ids=["cuelgue", "503"])
def test_un_tropiezo_se_reintenta_una_vez(first):
    answers = [first, httpx.Response(200, text="ok")]

    def handler(_):
        a = answers.pop(0)
        if isinstance(a, Exception):
            raise a
        return a

    with httpx.Client(transport=coverages.SecondChance(httpx.MockTransport(handler))) as c:
        assert c.get("http://x").text == "ok"
    assert answers == []


def test_no_insiste_mas_de_una_vez():
    calls = []

    def handler(request):
        calls.append(request)
        raise httpx.ConnectError("caído")

    with httpx.Client(transport=coverages.SecondChance(httpx.MockTransport(handler))) as c:
        with pytest.raises(httpx.ConnectError):
            c.get("http://x")
    assert len(calls) == 2


@pytest.mark.red
@pytest.mark.parametrize("coverage,bbox", [
    (coverages.TERRAIN, (452001, 4066003, 452290, 4066288)),
    (coverages.TERRAIN_CANARIAS, (350001, 3130003, 350290, 3130288)),
    (coverages.VEGETATION, (452001, 4066003, 452290, 4066288)),
], ids=lambda v: getattr(v, "id", ""))
def test_ign_en_vivo(coverage, bbox):
    with coverages.new_client() as c:
        g = coverages.fetch_grid(c, coverage, bbox)
        assert g.bbox == pytest.approx(coverages.snap(bbox, coverage))
        assert np.isfinite(g.z).all()
        assert (g.z % 1 > 0).any(), "alturas redondeadas al metro"
        jpg = coverages.fetch_ortho(c, g.bbox, g.epsg, 256, 256)
        assert len(jpg) > 2000
