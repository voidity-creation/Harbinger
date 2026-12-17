"""GET /health: is the service up, and which models are loaded? (Render health check + backend)"""

from fastapi import APIRouter

from app.config import SERVICE_NAME, SERVICE_VERSION
from app.models.registry import Registry
from app.schemas import HealthResponse, ModelStatus

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    f, d, r = Registry.forecaster, Registry.detector, Registry.radar
    return HealthResponse(
        ok=True, service=SERVICE_NAME, version=SERVICE_VERSION,
        models={"forecaster": ModelStatus(loaded=f.is_trained, version=f.version),
                "hoardingDetector": ModelStatus(loaded=d.is_trained, version=d.version),
                "shockRadar": ModelStatus(loaded=r.is_trained, version=r.version)},
    )
