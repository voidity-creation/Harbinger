"""
Supply-gap forecaster.

Question it answers: "If things carry on as they are, how many days of supply
will this commodity have on each of the next N days, and when does it fall
below the danger line?"

How it works (in plain words)
-----------------------------
1. Everything is converted to DAYS OF SUPPLY  = (stock + import pipeline) / daily demand.
   Because the model only ever sees days of supply (not tonnes), one model works for
   every commodity and every division. Adding a new commodity needs no new code.
2. For a day t we describe the recent past with a few numbers ("features"):
   today's days of supply, how fast it changed over the last 7/14/28 days,
   how much of it is still at sea (pipeline), how fast the pipeline is changing,
   and how much prices moved.
3. A gradient-boosted tree model (scikit-learn HistGradientBoostingRegressor) learned
   from history how much days of supply changes h days later, for h = 1..60.
   It predicts the median change (robust to the odd extreme day).
4. The lower/upper band is NOT a guess by the model: it is the range of errors the
   model really made on days it had never seen during testing (the middle 80% of
   them), measured separately for 1-7, 8-14, 15-30 and 31-60 days ahead.
5. If no trained model file is available, or the history is too short, a simple
   trend rule is used instead, so the API never fails ("trend-fallback").

Shock what-if: if the backend says some imports are lost (pipelineLostT), those tonnes
never arrive, so the whole forecast path is shifted down by pipelineLostT / daily demand.
That is a transparent, explainable adjustment, not a guess by the model.

This file is used both by the API (predict) and by training/train_forecaster.py
(build_dataset), so training and serving compute features in exactly the same way.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Sequence

import numpy as np

LOOKBACK = 28                 # days of history the features look back over
MIN_HISTORY = LOOKBACK + 1    # the model needs at least this many daily points
MAX_TRAIN_HORIZON = 60        # trained for 1..60 days ahead; longer horizons are clamped

FEATURES = [
    "horizon_days",
    "dos",                    # days of supply today (stock + pipeline)
    "pipeline_share",         # share of today's days of supply still in the import pipeline
    "slope_7", "slope_14", "slope_28",   # change of days of supply per day
    "acceleration",           # slope_7 - slope_28 (is the decline speeding up?)
    "pipeline_slope_14",      # change of pipeline days per day (new import orders drying up?)
    "volatility_14",          # how jumpy the daily changes are
    "dos_vs_28d_mean",        # today vs the 28-day average (relative)
    "price_change_7", "price_change_28",  # price movement (NaN allowed when unknown)
]


@dataclass
class Series:
    """Daily history for one commodity (optionally one division), oldest day first."""
    dates: list[date]
    dos: np.ndarray            # days of supply (stock + pipeline) / demand
    pipeline_dos: np.ndarray   # pipeline / demand
    price: np.ndarray          # retail price, NaN when missing
    demand_t: float            # latest daily demand in tonnes


# ---------------------------------------------------------------------------
# Turning raw history into days of supply
# ---------------------------------------------------------------------------
def series_from_history(points: Sequence[Any]) -> Series:
    """
    points: objects or dicts with date, stock_t, daily_demand_t, pipeline_t, price.
    Missing days are filled by carrying the last known values forward, so the
    result always has exactly one value per calendar day.
    """
    def get(p, name):
        return p.get(name) if isinstance(p, dict) else getattr(p, name)

    rows = sorted(points, key=lambda p: get(p, "date"))
    if not rows:
        raise ValueError("history is empty")
    by_day = {get(p, "date"): p for p in rows}            # last point wins if a day repeats
    first, last = get(rows[0], "date"), get(rows[-1], "date")
    dates, dos, pipe, price = [], [], [], []
    prev = None
    for i in range((last - first).days + 1):
        d = first + timedelta(i)
        p = by_day.get(d, prev)
        prev = p
        demand = float(get(p, "daily_demand_t"))
        stock = float(get(p, "stock_t"))
        pipeline = float(get(p, "pipeline_t") or 0.0)
        pr = get(p, "price")
        dates.append(d)
        dos.append((stock + pipeline) / demand)
        pipe.append(pipeline / demand)
        price.append(float(pr) if pr is not None else math.nan)
    return Series(dates, np.array(dos), np.array(pipe), np.array(price),
                  float(get(rows[-1], "daily_demand_t")))


# ---------------------------------------------------------------------------
# Features
# ---------------------------------------------------------------------------
def _pct_change(now: float, before: float) -> float:
    if math.isnan(now) or math.isnan(before) or before <= 0:
        return math.nan
    return now / before - 1.0


def anchor_features(s: Series, t: int) -> list[float]:
    """Features describing day t (needs t >= LOOKBACK). Horizon is added separately."""
    dos, pipe, price = s.dos, s.pipeline_dos, s.price
    d_now = dos[t]
    slope = {k: (d_now - dos[t - k]) / k for k in (7, 14, 28)}
    window = dos[t - 14: t + 1]
    mean28 = float(np.mean(dos[t - 27: t + 1]))
    return [
        d_now,
        pipe[t] / d_now if d_now > 0 else 0.0,
        slope[7], slope[14], slope[28],
        slope[7] - slope[28],
        (pipe[t] - pipe[t - 14]) / 14,
        float(np.std(np.diff(window))),
        d_now / mean28 - 1.0 if mean28 > 0 else 0.0,
        _pct_change(price[t], price[t - 7]),
        _pct_change(price[t], price[t - 28]),
    ]


def build_dataset(series_list: Sequence[Series], last_target_index: dict[int, int] | None = None,
                  first_anchor: dict[int, int] | None = None, max_h: int = MAX_TRAIN_HORIZON):
    """
    Training rows: for every series, every anchor day t and every horizon h,
    X = features(t, h) and y = dos[t+h] - dos[t]  (the change we want to predict).

    last_target_index[i]: the target day t+h must be <= this index (prevents the
    training set from peeking into the test period). first_anchor[i]: earliest t.
    Returns X, y, and meta rows (series index, t, h) for evaluation.
    """
    X, y, meta = [], [], []
    for i, s in enumerate(series_list):
        n = len(s.dos)
        end = n - 1 if last_target_index is None else min(n - 1, last_target_index[i])
        start = LOOKBACK if first_anchor is None else max(LOOKBACK, first_anchor[i])
        for t in range(start, end):
            base = anchor_features(s, t)
            for h in range(1, min(max_h, end - t) + 1):
                X.append([h] + base)
                y.append(s.dos[t + h] - s.dos[t])
                meta.append((i, t, h))
    return np.array(X, dtype=float), np.array(y, dtype=float), meta


def trend_baseline(s: Series, t: int, h: int, window: int = 14) -> float:
    """Simple rule: continue the straight-line trend of the last `window` days."""
    w = min(window, t)
    slope = (s.dos[t] - s.dos[t - w]) / w if w > 0 else 0.0
    return max(s.dos[t] + slope * h, 0.0)


# ---------------------------------------------------------------------------
# The forecaster used by the API
# ---------------------------------------------------------------------------
class Forecaster:
    """Wraps the trained models (or the fallback rule) behind one predict() call."""

    def __init__(self, bundle: dict | None):
        self.bundle = bundle
        self.model = bundle["model"] if bundle else None
        self.version = bundle["version"] if bundle else "trend-fallback"
        # [(h_from, h_to, low_rel_error, high_rel_error), ...] measured on unseen test days
        self.band = bundle["band"] if bundle else [(1, 10_000, -0.15, 0.15)]

    @property
    def is_trained(self) -> bool:
        return self.model is not None

    def band_for(self, h: int) -> tuple[float, float]:
        for lo_h, hi_h, lo, hi in self.band:
            if lo_h <= h <= hi_h:
                return lo, hi
        return self.band[-1][2], self.band[-1][3]      # beyond the last bucket: widest band

    def holdout_mape(self, commodity_id: str) -> float | None:
        """Error measured on held-out data during training (None for the fallback)."""
        if not self.bundle:
            return None
        m = self.bundle["metrics"]
        per = m.get("national_by_commodity", {}).get(commodity_id)
        return round((per or m["overall"])["model"]["mape"], 4)

    def predict(self, history: Sequence[Any], horizon_days: int, gap_threshold_days: float,
                pipeline_lost_t: float = 0.0, commodity_id: str = "",
                new_orders_lost_t_per_day: float = 0.0) -> dict:
        """
        Shock scenario: pipeline_lost_t removes imports that are already on order.
        new_orders_lost_t_per_day removes the orders that would normally still be placed with the
        banned country. Without it the model assumes trade goes on as usual, which is far too rosy.
        This is the case where no other country fills the gap.
        """
        s = series_from_history(history)
        t = len(s.dos) - 1
        shift = pipeline_lost_t / s.demand_t if s.demand_t > 0 else 0.0
        start_dos = max(s.dos[t] - shift, 0.0)

        use_model = self.is_trained and t >= LOOKBACK
        hs = np.arange(1, horizon_days + 1)
        if use_model:
            base = anchor_features(s, t)
            # beyond the trained range, keep using the last trained horizon's change
            X = np.array([[min(h, MAX_TRAIN_HORIZON)] + base for h in hs])
            mid = s.dos[t] + self.model.predict(X)
            version = self.version
        else:
            mid = np.array([trend_baseline(s, t, h) for h in hs])
            version = "trend-fallback"
        mid = np.clip(mid, 0.0, None)
        rel = np.array([self.band_for(int(h)) for h in hs])
        lo, hi = mid * (1 + rel[:, 0]), mid * (1 + rel[:, 1])

        drift = new_orders_lost_t_per_day / s.demand_t * hs if s.demand_t > 0 else 0.0
        mid, lo, hi = (np.clip(a - shift - drift, 0.0, None) for a in (mid, lo, hi))
        points, gap_date = [], None
        for i in range(horizon_days):
            day = s.dates[-1] + timedelta(i + 1)
            points.append(dict(date=day, value=round(float(mid[i]), 2),
                               lower=round(float(lo[i]), 2), upper=round(float(hi[i]), 2)))
            if gap_date is None and mid[i] < gap_threshold_days:
                gap_date = day
        return dict(
            model_version=version,
            current_days_of_supply=round(float(start_dos), 2),
            days_of_supply=points,
            gap_date=gap_date,
            mape=self.holdout_mape(commodity_id) if use_model else None,
            used_fallback=not use_model,
        )
