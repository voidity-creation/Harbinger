"""
Request and response shapes for the AI service, exactly the AI part of
docs/API_CONTRACT.md. JSON uses camelCase (like the rest of the API); Python
code uses snake_case. Pydantic converts between them automatically.

FastAPI uses these classes to validate every request (bad input -> HTTP 422 with
a clear message) and to draw the test page at /docs.
"""

from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel

from app.config import DEFAULT_GAP_THRESHOLD_DAYS, DEFAULT_HORIZON_DAYS, MAX_HORIZON_DAYS


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


# ---------------------------------------------------------------------------
# GET /health
# ---------------------------------------------------------------------------
class ModelStatus(ApiModel):
    loaded: bool
    version: str


class HealthResponse(ApiModel):
    ok: bool
    service: str
    version: str
    models: dict[str, ModelStatus]


# ---------------------------------------------------------------------------
# POST /forecast
# ---------------------------------------------------------------------------
class HistoryPoint(ApiModel):
    date: date
    stock_t: float = Field(ge=0, description="Total stock held on that day, tonnes")
    daily_demand_t: float = Field(gt=0, description="Daily demand, tonnes (national, or the division's share)")
    pipeline_t: float = Field(0, ge=0, description="Imports ordered but not yet arrived, tonnes")
    price: float | None = Field(None, gt=0, description="Average retail price that day (optional)")


class ForecastRequest(ApiModel):
    commodity_id: str = Field(min_length=1, max_length=20, examples=["onion"])
    division_id: int | None = Field(None, description="Leave out for a national forecast")
    history: list[HistoryPoint] = Field(min_length=1, description="Daily history, oldest first. 90 days recommended, "
                                                                  "at least 29 for the AI model")
    horizon_days: int = Field(DEFAULT_HORIZON_DAYS, ge=1, le=MAX_HORIZON_DAYS)
    scenario: Literal["normal", "shock"] = "normal"
    pipeline_lost_t: float | None = Field(None, ge=0, description="shock only: tonnes of imports that will not arrive")
    pipeline_lost_pct: float | None = Field(None, ge=0, le=100,
                                            description="shock only: % of today's pipeline that will not arrive "
                                                        "(used when pipelineLostT is not given)")
    new_orders_lost_t_per_day: float = Field(0, ge=0, description="shock only: tonnes per day that were normally "
                                                                  "ordered from the affected country and now stop")
    gap_threshold_days: float = Field(DEFAULT_GAP_THRESHOLD_DAYS, gt=0,
                                      description="gapDate = first day the forecast falls below this")

    @model_validator(mode="after")
    def one_point_per_day(self):
        days = [p.date for p in self.history]
        if len(days) != len(set(days)):
            raise ValueError("history has more than one point for the same date")
        return self


class ForecastPoint(ApiModel):
    date: date
    value: float = Field(description="Forecast days of supply")
    lower: float
    upper: float


class ForecastResponse(ApiModel):
    commodity_id: str
    division_id: int | None
    scenario: Literal["normal", "shock"]
    model_version: str
    horizon_days: int
    current_days_of_supply: float = Field(description="Today, after removing lost imports in a shock scenario")
    days_of_supply: list[ForecastPoint]
    gap_date: date | None = Field(description="First forecast day below gapThresholdDays, null if none")
    gap_threshold_days: float
    mape: float | None = Field(description="Model error on held-out test days (0.05 = 5%). null for the fallback")
    used_fallback: bool


# ---------------------------------------------------------------------------
# POST /anomaly/score
# ---------------------------------------------------------------------------
class HolderPoint(ApiModel):
    date: date
    stock_t: float = Field(ge=0, description="Stock at the end of that day, tonnes")
    outflow_t: float = Field(0, ge=0, description="Total stock-out movements that day, tonnes")


class HolderSeries(ApiModel):
    holder_id: int
    series: list[HolderPoint] = Field(description="Daily, oldest first. 81 days recommended (21 checked + 60 normal), "
                                                  "at least 35")


class AnomalyRequest(ApiModel):
    commodity_id: str = Field(min_length=1, max_length=20, examples=["onion"])
    holders: list[HolderSeries] = Field(max_length=5000)
    price_change_pct: float | None = Field(None, description="% change of the average retail price over the last "
                                                             "21 days, e.g. 18 for +18%")


class AnomalySignals(ApiModel):
    unusualness: float
    hoarding_evidence: float
    out_ratio: float
    days_no_sale: int
    stock_change: float
    buy_vs_sales: float
    held_share: float
    window_change: float
    cover_days: float


class AnomalyResult(ApiModel):
    holder_id: int
    score: float = Field(description="0..1. The backend creates a red alert above 0.8")
    level: Literal["red", "amber", "none"]
    reasons: list[str]
    reasons_bn: list[str]
    signals: AnomalySignals | None = None


# ---------------------------------------------------------------------------
# POST /radar/classify
# ---------------------------------------------------------------------------
class RadarCommodity(ApiModel):
    id: str = Field(min_length=1, max_length=20)
    names: list[str] = Field(default_factory=list, max_length=10, description="English and Bangla name from the database")


class RadarRequest(ApiModel):
    headline: str = Field(min_length=5, max_length=400, examples=["Brazil halts raw sugar exports"])
    commodities: list[RadarCommodity] = Field(default_factory=list, max_length=500,
                                              description="Optional: the commodities in the database, so that newly "
                                                          "added ones are recognised by name")


class RadarResponse(ApiModel):
    commodity_id: str | None = Field(description="First commodity named in the headline, null if none")
    commodity_ids: list[str] = Field(description="Every commodity named")
    country: str | None = Field(description="Country that took the measure")
    event_type: Literal["export_ban", "export_restriction", "duty_hike", "none"]
    confidence: float
    reason: str = Field(description="Why, in a few words")
    model_version: str
    used_fallback: bool
