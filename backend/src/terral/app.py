"""API de Terral. Los routers de cada fase se montan aquí."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from pydantic import BaseModel

from terral import db
from terral.farm.routes import router as farm
from terral.parcels.routes import router as parcels
from terral.parcels.terrain_routes import router as terrain
from terral.places import router as places
from terral.sensors.routes import router as sensors


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    db.create_tables()
    yield


app = FastAPI(title="Terral", version="0.1.0", lifespan=lifespan)
app.include_router(parcels)
app.include_router(terrain)
app.include_router(places)
app.include_router(sensors)
app.include_router(farm)


class Health(BaseModel):
    status: str
    version: str


@app.get("/api/health", tags=["sistema"])
def health() -> Health:
    return Health(status="ok", version=app.version)
