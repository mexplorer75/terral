"""Sensores de una parcela y entrada de sus lecturas.

Aquí no se genera ninguna lectura: solo existen las que llegan con la clave del aparato.
"""

from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated

import shapely
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import delete
from sqlalchemy.dialects.sqlite import insert
from sqlmodel import Session, select

from terral.geo.frame import LocalFrame
from terral.parcels.models import Parcel, now
from terral.parcels.routes import Db, get_parcel
from terral.sensors.kinds import KINDS, problem
from terral.sensors.models import (
    KindOut,
    LastReading,
    Reading,
    ReadingsIn,
    ReadingsSaved,
    Sensor,
    SensorCreate,
    SensorOut,
    SensorUpdate,
    SensorWithKey,
)

router = APIRouter(prefix="/api", tags=["sensores"])
Key = Annotated[HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))]

OLDEST = datetime(2000, 1, 1, tzinfo=UTC)  # antes de esto, el reloj del aparato no está en hora
AHEAD = timedelta(minutes=5)  # lo que puede adelantar


def _hash(key: str) -> str:
    # Basta un resumen simple: la clave es aleatoria y larga, no una contraseña elegida por alguien.
    return hashlib.sha256(key.encode()).hexdigest()


def _get(db: Session, sensor_id: int) -> Sensor:
    sensor = db.get(Sensor, sensor_id)
    if sensor is None:
        raise HTTPException(404, "Ese sensor ya no existe")
    return sensor


def _out(db: Session, s: Sensor) -> SensorOut:
    last = db.exec(select(Reading).where(Reading.sensor_id == s.id).order_by(Reading.at_ms.desc()).limit(1)).first()
    kind = KINDS[s.kind]
    return SensorOut(
        **s.model_dump(include={"id", "name", "kind", "x", "z"}),
        label=kind.label,
        unit=kind.unit,
        last=LastReading(at=datetime.fromtimestamp(last.at_ms / 1000, UTC), value=last.value) if last else None,
    )


def _check_place(parcel: Parcel, x: float, z: float) -> None:
    ring = LocalFrame(parcel.origin_lon, parcel.origin_lat).to_scene(parcel.ring)
    if not shapely.Polygon(ring).covers(shapely.Point(x, z)):
        raise HTTPException(422, "El sensor queda fuera de la linde de la parcela.")


def _store(db: Session, s: Sensor) -> SensorOut:
    db.add(s)
    db.commit()
    db.refresh(s)
    return _out(db, s)


def forget_parcel(db: Session, parcel_id: int) -> None:
    """Borra los sensores de una parcela y sus lecturas. Lo confirma quien llama."""
    ids = select(Sensor.id).where(Sensor.parcel_id == parcel_id)
    db.exec(delete(Reading).where(Reading.sensor_id.in_(ids)))
    db.exec(delete(Sensor).where(Sensor.parcel_id == parcel_id))


@router.get("/sensor-kinds")
def kinds() -> list[KindOut]:
    return [KindOut(kind=k, label=v.label, unit=v.unit) for k, v in KINDS.items()]


@router.get("/parcels/{parcel_id}/sensors")
def list_sensors(parcel_id: int, db: Db) -> list[SensorOut]:
    get_parcel(db, parcel_id)
    return [_out(db, s) for s in db.exec(select(Sensor).where(Sensor.parcel_id == parcel_id).order_by(Sensor.id))]


@router.post("/parcels/{parcel_id}/sensors", status_code=201)
def create_sensor(parcel_id: int, body: SensorCreate, db: Db) -> SensorWithKey:
    _check_place(get_parcel(db, parcel_id), body.x, body.z)
    key = secrets.token_urlsafe(24)
    sensor = Sensor(parcel_id=parcel_id, key_hash=_hash(key), **body.model_dump())
    return SensorWithKey(sensor=_store(db, sensor), key=key)


@router.put("/sensors/{sensor_id}")
def update_sensor(sensor_id: int, body: SensorUpdate, db: Db) -> SensorOut:
    sensor = _get(db, sensor_id)
    # Si el contorno ha encogido puede estar ya fuera: cambiarle el nombre no obliga a moverlo.
    if (body.x, body.z) != (sensor.x, sensor.z):
        _check_place(get_parcel(db, sensor.parcel_id), body.x, body.z)
    sensor.name, sensor.x, sensor.z = body.name, body.x, body.z
    return _store(db, sensor)


@router.delete("/sensors/{sensor_id}", status_code=204)
def delete_sensor(sensor_id: int, db: Db) -> None:
    sensor = _get(db, sensor_id)
    db.exec(delete(Reading).where(Reading.sensor_id == sensor_id))
    db.delete(sensor)
    db.commit()


@router.post("/sensors/{sensor_id}/key")
def new_key(sensor_id: int, db: Db) -> SensorWithKey:
    """Clave nueva. La anterior deja de valer en el acto."""
    sensor = _get(db, sensor_id)
    key = secrets.token_urlsafe(24)
    sensor.key_hash = _hash(key)
    return SensorWithKey(sensor=_store(db, sensor), key=key)


@router.post("/sensors/{sensor_id}/readings")
def receive(sensor_id: int, body: ReadingsIn, key: Key, db: Db) -> ReadingsSaved:
    """Lecturas de un aparato, con ``Authorization: Bearer <su clave>``. O entran todas o ninguna.

    Reenviar lo mismo no lo duplica, así que tras un corte se puede repetir el envío sin más.
    """
    sensor = _get(db, sensor_id)
    if key is None or not secrets.compare_digest(_hash(key.credentials), sensor.key_hash):
        raise HTTPException(401, "Falta la clave del sensor o no es la suya", {"WWW-Authenticate": "Bearer"})
    arrival = now()
    rows = []
    for i, r in enumerate(body.readings, 1):
        at = r.at or arrival
        wrong = problem(sensor.kind, r.value)
        if not OLDEST <= at <= arrival + AHEAD:
            wrong = f"la fecha {at.isoformat()} no puede ser: revisa el reloj del aparato"
        if wrong:
            raise HTTPException(422, f"Lectura {i}: {wrong}. No se ha guardado ninguna.")
        rows.append({"sensor_id": sensor_id, "at_ms": round(at.timestamp() * 1000), "value": r.value})
    saved = db.exec(insert(Reading).values(rows).on_conflict_do_nothing()).rowcount
    db.commit()
    return ReadingsSaved(saved=saved, repeated=len(rows) - saved)
