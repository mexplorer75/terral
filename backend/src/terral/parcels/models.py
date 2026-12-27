from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, FiniteFloat, StringConstraints, model_validator
from pydantic import Field as Limits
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


class TreeEdits(SQLModel, table=True):
    """Correcciones a mano de los árboles de una parcela. Van aparte de lo detectado, que se puede recalcular."""

    __tablename__ = "tree_edits"

    parcel_id: int = Field(primary_key=True, foreign_key="parcels.id")
    edits: list[dict] = Field(sa_column=Column(JSON, nullable=False))


Meters = Annotated[FiniteFloat, Limits(ge=-3000, le=3000)]  # de sobra para 1 km de lado
EditId = Annotated[str, StringConstraints(min_length=1, max_length=40)]


class EditedTree(BaseModel):
    x: Meters
    z: Meters
    radius_m: float = Limits(ge=0.3, le=10)
    height_m: float = Limits(ge=0.5, le=40)
    color: str = Limits(pattern="^#[0-9a-f]{6}$")


class TreeEdit(BaseModel):
    """``origin`` es dónde se detectó el árbol, o nada si se añadió; sin ``tree``, está quitado."""

    id: EditId
    origin: tuple[Meters, Meters] | None
    tree: EditedTree | None

    @model_validator(mode="after")
    def _something(self) -> TreeEdit:
        if self.origin is None and self.tree is None:
            raise ValueError("Una corrección necesita un árbol detectado o uno nuevo")
        return self


class TreeEditList(BaseModel):
    edits: list[TreeEdit] = Limits(max_length=30_000)

    @model_validator(mode="after")
    def _unique(self) -> TreeEditList:
        if len({e.id for e in self.edits}) != len(self.edits):
            raise ValueError("Hay dos correcciones del mismo árbol")
        return self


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
