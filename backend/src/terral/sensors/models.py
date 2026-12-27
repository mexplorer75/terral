from __future__ import annotations

from datetime import datetime
from typing import Annotated

from pydantic import AwareDatetime, BaseModel, FiniteFloat, StringConstraints, field_validator
from pydantic import Field as Limits
from sqlalchemy import BigInteger
from sqlmodel import Field, SQLModel

from terral.parcels.models import now
from terral.sensors.kinds import KINDS

MAX_BATCH = 1000


class Sensor(SQLModel, table=True):
    """Aparato instalado en una parcela. Mide una sola cosa."""

    __tablename__ = "sensors"

    id: int | None = Field(default=None, primary_key=True)
    parcel_id: int = Field(foreign_key="parcels.id", index=True)
    name: str
    kind: str
    x: float  # metros de escena, como los árboles
    z: float
    key_hash: str  # la clave en sí no se guarda
    created_at: datetime = Field(default_factory=now)


class Reading(SQLModel, table=True):
    """Lo que envió un aparato. La clave doble impide guardar dos veces la misma medida."""

    __tablename__ = "readings"

    sensor_id: int = Field(primary_key=True, foreign_key="sensors.id")
    # Cuándo se midió, en milisegundos UTC: SQLite no guarda el huso de las fechas.
    at_ms: int = Field(primary_key=True, sa_type=BigInteger)
    value: float


Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


class SensorCreate(BaseModel):
    name: Name
    kind: str
    x: FiniteFloat
    z: FiniteFloat

    @field_validator("kind")
    @classmethod
    def _known(cls, kind: str) -> str:
        if kind not in KINDS:
            raise ValueError(f"Tipo desconocido. Los hay: {', '.join(KINDS)}")
        return kind


class SensorUpdate(BaseModel):
    """El tipo no se cambia: las lecturas guardadas dejarían de tener sentido."""

    name: Name
    x: FiniteFloat
    z: FiniteFloat


class LastReading(BaseModel):
    at: datetime
    value: float


class SensorOut(BaseModel):
    id: int
    name: str
    kind: str
    label: str
    unit: str
    x: float
    z: float
    last: LastReading | None  # nada si el aparato no ha enviado ninguna


class SensorWithKey(BaseModel):
    """Solo al crear el sensor o cambiarle la clave: después no se puede volver a ver."""

    sensor: SensorOut
    key: str


class KindOut(BaseModel):
    kind: str
    label: str
    unit: str


class ReadingIn(BaseModel):
    # Estricto: ni textos ni «true» se toman por números.
    value: Annotated[FiniteFloat, Limits(strict=True)]
    # Con huso, para no confundir hora local y UTC. Si falta, vale la de llegada.
    at: AwareDatetime | None = None


class ReadingsIn(BaseModel):
    readings: list[ReadingIn] = Limits(min_length=1, max_length=MAX_BATCH)


class ReadingsSaved(BaseModel):
    saved: int
    repeated: int  # ya había una de ese instante; no se cambia
