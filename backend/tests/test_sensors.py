from datetime import UTC, datetime, timedelta

import pytest
from sqlmodel import Session, select
from test_parcels import create, polygon

from terral import db
from terral.sensors.kinds import KINDS
from terral.sensors.models import Reading, Sensor


def add(api, parcel_id, **more):
    body = {"name": "Bancal alto", "kind": "temperatura", "x": 5, "z": -3} | more
    return api.post(f"/api/parcels/{parcel_id}/sensors", json=body)


@pytest.fixture
def placed(api):
    """Una parcela con un sensor: número de parcela, de sensor y clave."""
    p = create(api).json()["id"]
    r = add(api, p).json()
    return p, r["sensor"]["id"], r["key"]


def send(api, sensor_id, key, *readings):
    head = {"Authorization": f"Bearer {key}"} if key else {}
    return api.post(f"/api/sensors/{sensor_id}/readings", json={"readings": list(readings)}, headers=head)


def the_only(api, parcel_id):
    [s] = api.get(f"/api/parcels/{parcel_id}/sensors").json()
    return s


def rows(model):
    with Session(db.engine()) as s:
        return s.exec(select(model)).all()


def test_un_sensor_nuevo_no_tiene_lecturas(api, placed):
    s = the_only(api, placed[0])
    assert (s["name"], s["label"], s["unit"], s["x"], s["z"]) == (
        "Bancal alto",
        "Temperatura del aire",
        "°C",
        5,
        -3,
    )
    assert s["last"] is None
    assert placed[2] not in rows(Sensor)[0].model_dump_json()  # la clave no se guarda


def test_recibe_y_da_la_ultima_por_fecha_no_por_llegada(api, placed):
    p, sensor, key = placed
    t = datetime.now(UTC).replace(microsecond=0) - timedelta(hours=2)
    madrid = (t + timedelta(hours=2)).isoformat().replace("+00:00", "+02:00")  # el mismo instante
    r = send(api, sensor, key, {"value": 21.5, "at": t.isoformat()})
    assert (r.status_code, r.json()) == (200, {"saved": 1, "repeated": 0})
    send(api, sensor, key, {"value": 9, "at": (t - timedelta(hours=5)).isoformat()})
    assert send(api, sensor, key, {"value": 30, "at": madrid}).json() == {"saved": 0, "repeated": 1}
    last = the_only(api, p)["last"]
    assert last["value"] == 21.5
    assert datetime.fromisoformat(last["at"]) == t


def test_sin_fecha_vale_la_de_llegada(api, placed):
    send(api, placed[1], placed[2], {"value": 12})
    at = datetime.fromisoformat(the_only(api, placed[0])["last"]["at"])
    assert abs(datetime.now(UTC) - at) < timedelta(seconds=10)


def test_solo_entra_con_su_clave(api, placed):
    p, sensor, key = placed
    other = add(api, p, name="Otro").json()
    for wrong in (None, "x", other["key"], "ñ"):
        head = wrong.encode() if wrong == "ñ" else wrong
        if isinstance(head, bytes):
            r = api.post(
                f"/api/sensors/{sensor}/readings",
                json={"readings": [{"value": 1}]},
                headers={b"Authorization": b"Bearer " + head},
            )
        else:
            r = send(api, sensor, head, {"value": 1})
        assert r.status_code == 401
    fresh = api.post(f"/api/sensors/{sensor}/key").json()["key"]
    assert send(api, sensor, key, {"value": 1}).status_code == 401
    assert send(api, sensor, fresh, {"value": 1}).status_code == 200
    assert send(api, 999, key, {"value": 1}).status_code == 404


@pytest.mark.parametrize(
    "bad",
    [
        {"value": 400},
        {"value": "20"},
        {"value": True},
        {"value": None},
        {"value": 20, "at": "2026-05-01T10:00:00"},
        {"value": 20, "at": "1970-01-01T00:00:10Z"},
        {"value": 20, "at": "2090-01-01T00:00:00Z"},
    ],
    ids=["imposible", "texto", "booleano", "nada", "sin huso", "reloj a cero", "futuro"],
)
def test_una_lectura_mala_no_deja_entrar_el_envio(api, placed, bad):
    r = send(api, placed[1], placed[2], {"value": 20}, bad)
    assert r.status_code == 422
    assert rows(Reading) == []


def test_envio_grande_y_limite(api, placed):
    t = datetime.now(UTC) - timedelta(days=2)
    many = [{"value": 20, "at": (t + timedelta(minutes=i)).isoformat()} for i in range(1000)]
    assert send(api, placed[1], placed[2], *many).json()["saved"] == 1000
    assert send(api, placed[1], placed[2], *many, many[0]).status_code == 422
    assert send(api, placed[1], placed[2]).status_code == 422


@pytest.mark.parametrize("kind", KINDS)
def test_todos_los_tipos_se_pueden_crear(api, kind):
    p = create(api).json()["id"]
    s = add(api, p, kind=kind).json()["sensor"]
    assert {"kind": kind, "label": s["label"], "unit": s["unit"]} in api.get("/api/sensor-kinds").json()


def test_no_se_crea_mal(api):
    p = create(api).json()["id"]
    assert add(api, p, x=500).status_code == 422
    assert add(api, p, kind="viento").status_code == 422
    assert add(api, p, name="  ").status_code == 422
    assert add(api, 999).status_code == 404


def test_cambiar_nombre_y_sitio(api, placed):
    p, sensor, _ = placed
    url = f"/api/sensors/{sensor}"
    assert api.put(url, json={"name": "Bajo", "x": -20, "z": 10}).json()["name"] == "Bajo"
    assert api.put(url, json={"name": "Bajo", "x": -200, "z": 10}).status_code == 422
    # Al encoger la parcela queda fuera: sigue ahí y se le puede cambiar el nombre.
    small = polygon([(10, -20), (50, -20), (50, 20), (10, 20)])
    assert api.patch(f"/api/parcels/{p}", json={"boundary": small}).status_code == 200
    assert api.put(url, json={"name": "Fuera", "x": -20, "z": 10}).status_code == 200
    assert the_only(api, p)["name"] == "Fuera"


@pytest.mark.parametrize("what", ["sensor", "parcela"])
def test_al_borrar_no_quedan_lecturas_para_el_siguiente(api, placed, what):
    p, sensor, key = placed
    send(api, sensor, key, {"value": 20})
    url = f"/api/sensors/{sensor}" if what == "sensor" else f"/api/parcels/{p}"
    assert api.delete(url).status_code == 204
    assert rows(Reading) == []
    assert rows(Sensor) == []
