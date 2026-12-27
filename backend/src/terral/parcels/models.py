from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, StringConstraints
from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


def now() -> datetime:
    return datetime.now(UTC)


class Parcel(SQLModel, table=True):
    __tablename__ = "parcels"

    id: int | None = Field(default=None, primary_key=True)
    name: str
    # Anillo cerrado [[lon, lat], ...]
    ring: list[list[float]] = Field(sa_column=Column(JSON, nullable=False))
    # Origen de la escena 3D. Se fija al crear y no cambia al editar: lo que se coloque dentro no debe moverse.
    origin_lon: float
    origin_lat: float
    area_m2: float
    perimeter_m: float
    length_m: float
    width_m: float
    created_at: datetime = Field(default_factory=now)
    updated_at: datetime = Field(default_factory=now)


Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class Boundary(BaseModel):
    type: Literal["Polygon"] = "Polygon"
    coordinates: list[list[list[float]]]


class ParcelCreate(BaseModel):
    name: Name
    boundary: Boundary


class ParcelUpdate(BaseModel):
    name: Name | None = None
    boundary: Boundary | None = None


class ParcelOut(BaseModel):
    id: int
    name: str
    boundary: Boundary
    origin: tuple[float, float]
    area_m2: float
    perimeter_m: float
    length_m: float
    width_m: float

    @classmethod
    def of(cls, p: Parcel) -> ParcelOut:
        return cls(
            id=p.id,
            name=p.name,
            boundary=Boundary(coordinates=[p.ring]),
            origin=(p.origin_lon, p.origin_lat),
            **p.model_dump(include={"area_m2", "perimeter_m", "length_m", "width_m"}),
        )
