"""POST /radar/classify: what does this news headline mean for supply?

Called by the backend's shock service, which saves the answer into news_events and,
for a ban or restriction, runs the shock simulation and creates alerts.
"""

from fastapi import APIRouter, Depends

from app.models.registry import Registry
from app.schemas import RadarRequest, RadarResponse
from app.security import require_key

router = APIRouter(tags=["radar"], dependencies=[Depends(require_key)])


@router.post("/radar/classify", response_model=RadarResponse)
def classify(req: RadarRequest) -> RadarResponse:
    names = {c.id: [c.id, *c.names] for c in req.commodities}
    return RadarResponse(**Registry.radar.classify(req.headline, names))
