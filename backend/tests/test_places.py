import httpx
import pytest
from fastapi.testclient import TestClient

from terral import places
from terral.app import app
from terral.ign.coverages import new_client


@pytest.mark.parametrize("text", [
    "36.7567, -3.544",
    "36.7567,-3.544",
    "36,7567 -3,544",
    "36,7567,-3,544",
    "-3.544; 36.7567",
    "36.7567 N, 3.544 O",
    "36.7567° N 3.544° W",
    "36°45'24.12\"N 3°32'38.4\"W",
])
def test_coordenadas(text):
    assert places.parse_coordinates(text) == pytest.approx((-3.544, 36.7567), abs=1e-5)


@pytest.mark.parametrize("text", ["48.85, 2.35", "Calle Nueva 5, 3", "18600", "36.75", "Motril"])
def test_no_son_coordenadas_de_espana(text):
    assert places.parse_coordinates(text) is None


@pytest.mark.parametrize("text,ref", [
    ("18142A01800047", "18142A01800047"),
    ("18142a018 00047 0000 XX", "18142A01800047"),
    ("3284804VF5638C0001AB", "3284804VF5638C"),
    ("18142A018", None),
    ("Motril", None),
])
def test_referencia_catastral(text, ref):
    assert places.parse_cadastre(text) == ref


def c(address, muni, kind="callejero", province="Granada", **kw):
    base = {"id": "1", "type": kind, "address": address, "muni": muni, "province": province, "lat": 0, "lng": 0}
    return base | kw


def test_la_direccion_exacta_va_primero():
    wrong = c("KALEA CALLE NUEVA 13 5 (Lapuebla de Labarca)", "Lapuebla de Labarca", province="Álava")
    right = c("CALLE NUEVA 5, Motril", "Motril", kind="portal")
    assert places.rank("Calle Nueva 5, Motril", [wrong, right]) == [right]


def test_acentos_articulos_y_palabras_a_medias():
    alamos = c("AVENIDA RAMBLA DE LOS ALAMOS, Motril", "Motril")
    lobos = c("Rambla de los Lobos", "Guadix")
    assert places.rank("rambla los Álam", [lobos, alamos]) == [alamos]
    assert places.rank("nada que ver", [lobos, alamos]) == [lobos, alamos]


def test_textos_legibles_y_cero_no_es_posicion():
    p = places._place(c("CANADA MOTRIL (Motril)", "Motril"))
    assert (p.label, p.detail, p.position) == ("Canada Motril", "Vía, Motril, Granada", None)
    p = places._place(c("Motril, Motril", "Motril", kind="poblacion"))
    assert (p.label, p.detail) == ("Motril", "Población, Granada")


def test_si_el_servicio_falla_lo_dice(monkeypatch):
    down = httpx.MockTransport(lambda _: httpx.Response(500))
    monkeypatch.setattr(places, "new_client", lambda **_: httpx.Client(transport=down))
    r = TestClient(app).get("/api/places", params={"q": "Motril"})
    assert r.status_code == 502
    assert "no responde" in r.json()["detail"]


def test_sin_resultados(monkeypatch):
    empty = httpx.MockTransport(lambda _: httpx.Response(200))
    monkeypatch.setattr(places, "new_client", lambda **_: httpx.Client(transport=empty))
    assert TestClient(app).get("/api/places", params={"q": "asdfqwer"}).json() == []


@pytest.mark.red
@pytest.mark.parametrize("query", ["Motril", "Calle Nueva 5, Motril", "Camino de las Ventillas Motril", "18600",
                                   "18142A01800047"])
def test_en_vivo_todo_esto_es_motril(query):
    with new_client() as cl:
        ref = places.parse_cadastre(query)
        p = (places.find_cadastre(cl, ref) if ref else places.find_places(cl, query))[0]
        at = p.position or places.locate(cl, p.id, p.type, p.label)
    assert at.lon == pytest.approx(-3.52, abs=0.08)
    assert at.lat == pytest.approx(36.75, abs=0.08)


@pytest.mark.red
def test_en_vivo_referencia_que_no_existe():
    with new_client() as cl:
        assert places.find_cadastre(cl, "9999999XX9999X") == []
