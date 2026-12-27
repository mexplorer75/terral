import httpx
import pytest
from fastapi.testclient import TestClient

from terral import cadastre, places
from terral.app import app
from terral.ign.coverages import new_client
from terral.parcels.geometry import measure

SMALL = "36.75 -3.52 36.75 -3.519 36.751 -3.519 36.751 -3.52 36.75 -3.52"
BIG = "36.76 -3.52 36.76 -3.515 36.763 -3.515 36.763 -3.52 36.76 -3.52"
HUGE = "36.75 -3.52 36.75 -3.50 36.751 -3.50 36.751 -3.52 36.75 -3.52"
NOT_FOUND = b"""<?xml version='1.0' encoding="ISO-8859-1"?><ExceptionReport xmlns="http://www.opengis.net/ows/1.1">
<Exception><ExceptionText><![CDATA[No se ha encontrado la parcela X]]></ExceptionText></Exception>
</ExceptionReport>"""


def gml(*exteriors, interior=""):
    ring = "<g:{0}><g:LinearRing><g:posList>{1}</g:posList></g:LinearRing></g:{0}>"
    parts = "".join(ring.format("exterior", e) for e in exteriors)
    hole = ring.format("interior", interior) if interior else ""
    return (f'<F xmlns:g="gml" xmlns:c="cp"><c:areaValue uom="m2">9900</c:areaValue>{parts}{hole}</F>').encode()


def test_llega_latitud_primero_y_sale_longitud():
    o = cadastre.parse(gml(SMALL))
    assert o.ring[1] == [-3.519, 36.75]
    assert o.ring[0] == o.ring[-1]
    assert (o.official_area_m2, o.partial) == (9900, False)


def test_avisa_de_huecos_y_se_queda_con_el_trozo_mayor():
    assert cadastre.parse(gml(SMALL, interior=SMALL)).partial
    o = cadastre.parse(gml(SMALL, BIG))
    assert o.partial and o.ring[0] == [-3.52, 36.76]


def test_no_existe_o_no_se_entiende():
    assert cadastre.parse(NOT_FOUND) is None
    for raw in (b"<html>", gml(), NOT_FOUND.replace(b"No se ha encontrado", b"Fallo interno")):
        with pytest.raises(cadastre.CadastreError):
            cadastre.parse(raw)


@pytest.mark.parametrize("raw,status,text", [
    (gml(SMALL), 200, ""),
    (gml(HUGE), 422, "1000 m de lado"),
    (NOT_FOUND, 404, "no tiene"),
    (b"<html>", 502, "no responde"),
])
def test_api(monkeypatch, raw, status, text):
    fake = httpx.MockTransport(lambda _: httpx.Response(200, content=raw))
    monkeypatch.setattr(places, "new_client", lambda **_: httpx.Client(transport=fake))
    r = TestClient(app).get("/api/places/outline", params={"ref": "18142A01800047"})
    assert r.status_code == status
    assert text in r.text


@pytest.mark.red
@pytest.mark.parametrize("ref", ["18142A01800047", "17151A00300026"])
def test_en_vivo_la_superficie_es_la_oficial(ref):
    """Motril y Girona. La oficial se mide en el plano UTM: de ahí la tolerancia del 0,2 %."""
    with new_client() as c:
        o = cadastre.fetch_outline(c, ref)
    assert measure(o.ring)[0].area_m2 == pytest.approx(o.official_area_m2, rel=2e-3)
