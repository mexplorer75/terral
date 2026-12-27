"""API de Terral. Los routers de cada fase se montan aquí."""

from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="Terral", version="0.1.0")


class Health(BaseModel):
    status: str
    version: str


@app.get("/api/health", tags=["sistema"])
def health() -> Health:
    return Health(status="ok", version=app.version)
