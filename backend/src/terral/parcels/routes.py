from __future__ import annotations

from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from terral import cache
from terral.db import session
from terral.parcels.geometry import InvalidBoundary, Measures, clean_ring, measure
from terral.parcels.models import Boundary, Parcel, ParcelCreate, ParcelOut, ParcelUpdate, TreeEdits, now

router = APIRouter(prefix="/api/parcels", tags=["parcelas"])
Db = Annotated[Session, Depends(session)]


def _check(boundary: Boundary) -> tuple[list[list[float]], Measures, tuple[float, float]]:
    try:
        ring = clean_ring(boundary.coordinates)
        measures, center = measure(ring)
    except InvalidBoundary as e:
        raise HTTPException(422, str(e)) from e
    return ring, measures, center


def get_parcel(db: Session, parcel_id: int) -> Parcel:
    parcel = db.get(Parcel, parcel_id)
    if parcel is None:
        raise HTTPException(404, "Esa parcela ya no existe")
    return parcel


def _save(db: Session, parcel: Parcel) -> ParcelOut:
    db.add(parcel)
    db.commit()
    db.refresh(parcel)
    return ParcelOut.of(parcel)


@router.get("")
def list_parcels(db: Db) -> list[ParcelOut]:
    return [ParcelOut.of(p) for p in db.exec(select(Parcel).order_by(Parcel.id))]


@router.post("", status_code=201)
def create_parcel(body: ParcelCreate, db: Db) -> ParcelOut:
    ring, measures, (lon, lat) = _check(body.boundary)
    return _save(db, Parcel(name=body.name, ring=ring, origin_lon=lon, origin_lat=lat, **asdict(measures)))


@router.get("/{parcel_id}")
def read_parcel(parcel_id: int, db: Db) -> ParcelOut:
    return ParcelOut.of(get_parcel(db, parcel_id))


@router.patch("/{parcel_id}")
def update_parcel(parcel_id: int, body: ParcelUpdate, db: Db) -> ParcelOut:
    parcel = get_parcel(db, parcel_id)
    if body.name is not None:
        parcel.name = body.name
    if body.boundary is not None:
        ring, measures, _ = _check(body.boundary)
        parcel.ring = ring
        for key, value in asdict(measures).items():
            setattr(parcel, key, value)
    parcel.updated_at = now()
    return _save(db, parcel)


@router.delete("/{parcel_id}", status_code=204)
def delete_parcel(parcel_id: int, db: Db) -> None:
    parcel = get_parcel(db, parcel_id)
    # Aquí dentro porque esos módulos ya importan este.
    from terral.farm.models import Farm
    from terral.sensors.routes import forget_parcel

    forget_parcel(db, parcel_id)
    # SQLite reutiliza los números: si quedaran, las heredaría la siguiente parcela.
    for table in (TreeEdits, Farm):
        if row := db.get(table, parcel_id):
            db.delete(row)
    db.flush()
    db.delete(parcel)
    db.commit()
    cache.forget(parcel_id)
