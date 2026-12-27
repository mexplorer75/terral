"""Lo construido en una parcela: caminos, balsas, casetas, vallas y bancales, dibujado a mano sobre la foto."""

from __future__ import annotations

from typing import Annotated, Literal

import shapely
from pydantic import BaseModel, StringConstraints, model_validator
from pydantic import Field as Limits
from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel

from terral.parcels.models import Meters

ItemId = Annotated[str, StringConstraints(min_length=1, max_length=40)]
Point = tuple[Meters, Meters]  # metros de escena: x al este, z al sur


class Farm(SQLModel, table=True):
    __tablename__ = "farms"

    parcel_id: int = Field(primary_key=True, foreign_key="parcels.id")
    items: list[dict] = Field(sa_column=Column(JSON, nullable=False))


class Road(BaseModel):
    kind: Literal["camino"]
    id: ItemId
    points: list[Point] = Limits(min_length=2, max_length=500)
    width_m: float = Limits(ge=1, le=15)
    surface: Literal["tierra", "grava", "hormigon"]


class Pond(BaseModel):
    kind: Literal["balsa"]
    id: ItemId
    points: list[Point] = Limits(min_length=3, max_length=200)
    height_m: float = Limits(ge=0.5, le=6)  # del borde sobre el suelo más alto que toca
    edge: Literal["lamina", "hormigon"]

    @model_validator(mode="after")
    def _simple(self) -> Pond:
        shape = shapely.Polygon(self.points)
        if not shape.is_valid or shape.area < 1:
            raise ValueError("El borde de la balsa se cruza o no encierra nada")
        return self


class Hut(BaseModel):
    kind: Literal["caseta"]
    id: ItemId
    x: Meters
    z: Meters
    width_m: float = Limits(ge=1.5, le=30)
    length_m: float = Limits(ge=1.5, le=60)
    height_m: float = Limits(ge=2, le=8)  # de las paredes
    angle_deg: float = Limits(ge=0, le=360)
    roof: Literal["teja", "chapa", "plana"]


class Fence(BaseModel):
    kind: Literal["valla"]
    id: ItemId
    points: list[Point] = Limits(min_length=2, max_length=2000)
    closed: bool
    height_m: float = Limits(ge=0.5, le=3)


class Terrace(BaseModel):
    kind: Literal["bancal"]
    id: ItemId
    points: list[Point] = Limits(min_length=2, max_length=500)  # el borde, donde va el muro
    edge: Literal["muro", "talud"]
    height_m: float | None = Limits(default=None, gt=0, le=6)  # sin él, el que haga falta


Item = Annotated[Road | Pond | Hut | Fence | Terrace, Limits(discriminator="kind")]


class FarmItems(BaseModel):
    items: list[Item] = Limits(max_length=500)

    @model_validator(mode="after")
    def _unique(self) -> FarmItems:
        if len({i.id for i in self.items}) != len(self.items):
            raise ValueError("Hay dos elementos con el mismo identificador")
        return self
