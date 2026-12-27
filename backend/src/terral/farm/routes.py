from __future__ import annotations

from fastapi import APIRouter

from terral.farm.models import Farm, FarmItems
from terral.parcels.routes import Db, get_parcel

router = APIRouter(prefix="/api/parcels/{parcel_id}/farm", tags=["finca"])


@router.get("")
def read(parcel_id: int, db: Db) -> FarmItems:
    get_parcel(db, parcel_id)
    saved = db.get(Farm, parcel_id)
    return FarmItems(items=saved.items if saved else [])


@router.put("", status_code=204)
def save(parcel_id: int, body: FarmItems, db: Db) -> None:
    """Sustituye todos los elementos de la parcela."""
    get_parcel(db, parcel_id)
    row = db.get(Farm, parcel_id) or Farm(parcel_id=parcel_id, items=[])
    row.items = [i.model_dump(mode="json") for i in body.items]
    db.add(row)
    db.commit()
