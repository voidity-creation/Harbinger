"""POST /anomaly/score: hoarding score (0..1) and reasons for each holder.

Called by the backend's anomaly job (every hour), once per commodity. The backend
creates a 'hoarding' alert (+ alert_reasons) for every holder with score > 0.8.
Results come back sorted by score, highest first.
"""

from fastapi import APIRouter, Depends

from app.config import AMBER_SCORE, RED_SCORE
from app.models.registry import Registry
from app.schemas import AnomalyRequest, AnomalyResult
from app.security import require_key

router = APIRouter(tags=["hoarding"], dependencies=[Depends(require_key)])


def level_of(score: float) -> str:
    return "red" if score >= RED_SCORE else "amber" if score >= AMBER_SCORE else "none"


@router.post("/anomaly/score", response_model=list[AnomalyResult])
def score(req: AnomalyRequest) -> list[AnomalyResult]:
    raw = Registry.detector.score_holders([h.series for h in req.holders], req.price_change_pct)
    results = [AnomalyResult(holder_id=h.holder_id, level=level_of(r["score"]), **r)
               for h, r in zip(req.holders, raw)]
    return sorted(results, key=lambda r: -r.score)
