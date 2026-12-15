"""
Train the supply-gap forecaster and measure how good it is.

    python -m training.train_forecaster            # uses DATABASE_URL from ai-service/.env

Steps
1. Load daily days-of-supply history (national + per division) from PostgreSQL.
2. Honest test: train only on the older part of the history, then forecast the
   last TEST_DAYS days the model has never seen, and compare with what really
   happened. Only the NATIONAL series are used for training: tests showed the
   noisier division series made the forecasts worse (see README). The error is reported as MAPE (mean absolute percentage error),
   next to two simple baselines the model has to beat:
     - "persistence": days of supply stays where it is today
     - "trend-14":    the straight-line trend of the last 14 days continues
   The errors on those unseen days also give the forecast band: the middle 80%
   of the relative errors, per horizon bucket.
3. Train the final model on ALL the national history and save it to
   artifacts/forecaster.joblib, with the test results and the band inside
   (the API returns that MAPE with every forecast). A readable copy goes to
   artifacts/forecaster_metrics.json.
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone

import joblib
import numpy as np
import sklearn
from sklearn.ensemble import HistGradientBoostingRegressor

from app.config import ARTIFACTS_DIR, FORECASTER_FILE
from app.models.forecaster import FEATURES, MAX_TRAIN_HORIZON, build_dataset, trend_baseline
from training.history import connect, load_supply_series

TEST_DAYS = 60
VERSION = "gbr-dos-v1"
HORIZON_BUCKETS = [(1, 7), (8, 14), (15, 30), (31, 60)]


def make_model() -> HistGradientBoostingRegressor:
    return HistGradientBoostingRegressor(loss="quantile", quantile=0.5, max_iter=300, learning_rate=0.05,
                                         max_leaf_nodes=31, min_samples_leaf=40, l2_regularization=1.0,
                                         random_state=0)


def mape(pred: np.ndarray, actual: np.ndarray) -> float:
    ok = actual > 0.5
    return float(np.mean(np.abs(pred[ok] - actual[ok]) / actual[ok]))


def evaluate(series, model, X, meta):
    """Compare model vs baselines on the test rows. Returns (metrics, band)."""
    pred = model.predict(X)
    rows = []
    for j, (i, t, h) in enumerate(meta):
        s = series[i].series
        m = max(s.dos[t] + pred[j], 0.0)
        rows.append(dict(i=i, h=h, actual=s.dos[t + h], model=m, persistence=s.dos[t],
                         trend14=trend_baseline(s, t, h),
                         rel_err=(s.dos[t + h] - m) / m if m > 0 else 0.0))

    def summary(sel) -> dict:
        if not sel:
            return {}
        a = np.array([r["actual"] for r in sel])
        out = {name: {"mape": round(mape(np.array([r[name] for r in sel]), a), 4)}
               for name in ("model", "persistence", "trend14")}
        out["rows"] = len(sel)
        return out

    result = {"overall": summary(rows), "national_by_commodity": {}, "national_by_horizon": {}}
    for c in sorted({s.commodity_id for s in series}):
        result["national_by_commodity"][c] = summary([r for r in rows if series[r["i"]].commodity_id == c])
    band = []
    for lo, hi in HORIZON_BUCKETS:
        sel = [r for r in rows if lo <= r["h"] <= hi]
        result["national_by_horizon"][f"{lo}-{hi}"] = summary(sel)
        e = np.array([r["rel_err"] for r in sel])
        band.append((lo, hi, round(float(np.quantile(e, 0.10)), 4), round(float(np.quantile(e, 0.90)), 4)))
    return result, band


def print_table(m: dict) -> None:
    def line(label, d):
        if d:
            print(f"  {label:<22}{d['model']['mape']:>8.1%}{d['persistence']['mape']:>13.1%}"
                  f"{d['trend14']['mape']:>11.1%}{d['rows']:>8}")
    print(f"\n  {'MAPE on unseen days':<22}{'model':>8}{'persistence':>13}{'trend-14':>11}{'rows':>8}")
    line("national, all", m["overall"])
    for c, d in m["national_by_commodity"].items():
        line(f"  {c}", d)
    for b, d in m["national_by_horizon"].items():
        line(f"  {b} days ahead", d)


def main() -> None:
    ap = argparse.ArgumentParser(description="Train the BazaarPulse supply-gap forecaster.")
    ap.add_argument("--database-url", help="override DATABASE_URL")
    args = ap.parse_args()

    with connect(args.database_url) as conn:
        series = [s for s in load_supply_series(conn) if s.division_id is None]   # national only
    n_days = len(series[0].series.dos)
    print(f"Loaded {len(series)} national daily series ({', '.join(s.commodity_id for s in series)}), "
          f"{n_days} days each.")
    if n_days < TEST_DAYS + 60:
        raise SystemExit(f"Need at least {TEST_DAYS + 60} days of history, found {n_days}.")

    # 1) honest test: train on older data only, test on the last TEST_DAYS days
    split = n_days - 1 - TEST_DAYS
    only = [s.series for s in series]
    X_tr, y_tr, _ = build_dataset(only, last_target_index={i: split for i in range(len(only))})
    X_te, _, meta_te = build_dataset(only, first_anchor={i: split for i in range(len(only))})
    print(f"Test: {len(X_tr):,} training rows (targets up to {series[0].series.dates[split]}), "
          f"{len(X_te):,} test rows (forecasts made from {series[0].series.dates[split]} on)")
    metrics, band = evaluate(series, make_model().fit(X_tr, y_tr), X_te, meta_te)
    print_table(metrics)
    print("  80% band (relative error on unseen days): "
          + ", ".join(f"{lo}-{hi}d {a:+.0%}/{b:+.0%}" for lo, hi, a, b in band))

    # 2) final model on all the history
    X_all, y_all, _ = build_dataset(only)
    model = make_model().fit(X_all, y_all)
    info = dict(
        version=VERSION,
        trained_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        history=f"{series[0].series.dates[0]} to {series[0].series.dates[-1]}",
        commodities=sorted({s.commodity_id for s in series}),
        series="national only", train_rows=len(X_all), test_days=TEST_DAYS,
        max_horizon_trained=MAX_TRAIN_HORIZON, features=FEATURES,
        sklearn_version=sklearn.__version__,
        note="Trained and tested on SYNTHETIC data from data_gen (calibrated to national planning "
             "figures). Real accuracy must be re-measured once real trader data exists.",
    )
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(dict(info, model=model, band=band, metrics=metrics), FORECASTER_FILE, compress=3)
    (ARTIFACTS_DIR / "forecaster_metrics.json").write_text(json.dumps(dict(info, band=band, metrics=metrics), indent=2),
                                                           encoding="utf-8")
    print(f"\nSaved {FORECASTER_FILE.relative_to(FORECASTER_FILE.parent.parent)} "
          f"({FORECASTER_FILE.stat().st_size / 1024:.0f} KB) and forecaster_metrics.json")


if __name__ == "__main__":
    main()
