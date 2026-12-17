"""POST /forecast: days of supply for the next N days, gap date and model error.

Called by the backend's forecast job (every hour) and by the shock simulator
(scenario = "shock"). The backend saves the answer into forecasts + forecast_points.
"""

from fastapi import APIRouter, Depends

from app.models.registry import Registry
from app.schemas import ForecastRequest, ForecastResponse
from app.security import require_key

router = APIRouter(tags=["forecast"], dependencies=[Depends(require_key)])


@router.post("/forecast", response_model=ForecastResponse)
def forecast(req: ForecastRequest) -> ForecastResponse:
    lost_t = 0.0
    if req.scenario == "shock":
        if req.pipeline_lost_t is not None:
            lost_t = req.pipeline_lost_t
        elif req.pipeline_lost_pct is not None:
            latest = max(req.history, key=lambda p: p.date)
            lost_t = latest.pipeline_t * req.pipeline_lost_pct / 100.0
    result = Registry.forecaster.predict(req.history, req.horizon_days, req.gap_threshold_days,
                                         pipeline_lost_t=lost_t, commodity_id=req.commodity_id,
                                         new_orders_lost_t_per_day=req.new_orders_lost_t_per_day
                                         if req.scenario == "shock" else 0.0)
    return ForecastResponse(commodity_id=req.commodity_id, division_id=req.division_id, scenario=req.scenario,
                            horizon_days=req.horizon_days, gap_threshold_days=req.gap_threshold_days, **result)
