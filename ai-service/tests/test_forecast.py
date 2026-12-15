"""Forecaster checks. Run from ai-service/:  python -m pytest tests"""

from datetime import timedelta

import joblib
import pytest

from app.config import FORECASTER_FILE
from app.models.forecaster import MIN_HISTORY, Forecaster, series_from_history
from tests.helpers import supply_history

trained = pytest.mark.skipif(not FORECASTER_FILE.exists(), reason="artifacts/forecaster.joblib not trained yet")


@pytest.fixture(scope="module")
def model():
    return Forecaster(joblib.load(FORECASTER_FILE)) if FORECASTER_FILE.exists() else Forecaster(None)


def test_missing_days_are_filled():
    h = supply_history(10)
    del h[4]                                   # a gap in the middle
    s = series_from_history(h)
    assert len(s.dos) == 10
    assert s.dos[4] == s.dos[3]                # carried forward


def test_days_of_supply_formula():
    s = series_from_history(supply_history(1, stock_t=300_000, pipeline_t=50_000, demand=10_000))
    assert s.dos[0] == pytest.approx(35.0, abs=0.3)


@trained
def test_forecast_shape_and_band(model):
    r = model.predict(supply_history(90), horizon_days=60, gap_threshold_days=30, commodity_id="onion")
    pts = r["days_of_supply"]
    assert len(pts) == 60 and not r["used_fallback"]
    assert pts[0]["date"] == supply_history(90)[-1]["date"] + timedelta(1)
    assert all(p["lower"] <= p["value"] <= p["upper"] and p["value"] >= 0 for p in pts)
    assert 0 < r["mape"] < 0.5
    assert r["model_version"].startswith("gbr")


@trained
def test_stable_supply_gives_no_gap(model):
    r = model.predict(supply_history(90), horizon_days=30, gap_threshold_days=20)
    assert r["gap_date"] is None                   # ~35 days of supply, nothing changing


def test_fallback_when_history_too_short(model):
    r = model.predict(supply_history(MIN_HISTORY - 5), horizon_days=14, gap_threshold_days=30)
    assert r["used_fallback"] and r["model_version"] == "trend-fallback" and r["mape"] is None


def test_fallback_without_model_file_finds_gap():
    falling = supply_history(60, stock_t=400_000, daily_change_t=-4000)    # losing 0.4 days of supply per day
    r = Forecaster(None).predict(falling, horizon_days=60, gap_threshold_days=10)
    assert r["used_fallback"] and r["gap_date"] is not None


def test_shock_moves_forecast_down_by_lost_imports(model):
    h = supply_history(90)
    normal = model.predict(h, 30, 30)
    shock = model.predict(h, 30, 30, pipeline_lost_t=50_000)               # 5 days of demand lost
    assert shock["current_days_of_supply"] == pytest.approx(normal["current_days_of_supply"] - 5, abs=0.01)
    for a, b in zip(normal["days_of_supply"], shock["days_of_supply"]):
        assert b["value"] == pytest.approx(max(a["value"] - 5, 0), abs=0.02)
