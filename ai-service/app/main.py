"""
BazaarPulse AI service (FastAPI).

Run locally from the ai-service/ folder:
    uvicorn app.main:app --reload --port 8000
then open http://localhost:8000/docs to try every endpoint in the browser.

Endpoints (see docs/API_CONTRACT.md, "AI service contract"):
    GET  /health          is it up, which models are loaded
    POST /forecast        supply-gap forecaster
    POST /anomaly/score   hoarding detector
    POST /radar/classify  shock radar (news headline -> export ban / restriction / duty / none)

The service is stateless: it never touches the database. The backend sends the
data, gets the answer and saves it.
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.config import SERVICE_NAME, SERVICE_VERSION
from app.models.registry import Registry
from app.routers import anomaly, forecast, health, radar

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_: FastAPI):
    Registry.load()          # read the trained model files once at start-up
    yield


app = FastAPI(
    title=SERVICE_NAME,
    version=SERVICE_VERSION,
    description="Supply-gap forecaster, hoarding detector and shock radar for BazaarPulse. "
                "Called only by the BazaarPulse backend.",
    lifespan=lifespan,
)
app.include_router(health.router)
app.include_router(forecast.router)
app.include_router(anomaly.router)
app.include_router(radar.router)


@app.get("/", include_in_schema=False)
def root() -> dict:
    return {"service": SERVICE_NAME, "docs": "/docs", "health": "/health"}
