"""
Train the hoarding detector and check it against the answer key.

    python -m training.train_anomaly
    python -m training.train_anomaly --check-database-url postgresql://.../other_db \
                                     --check-labels path/to/other_hoarding_labels.csv

Steps
1. Load every holder's daily stock and sales from PostgreSQL.
2. Cut each holder's history into many 21-day windows (every 2 days) and fit an
   Isolation Forest on them: it learns what normal trading looks like.
   No labels are used for training (in real life nobody hands you a list of hoarders).
3. Check the result against data_gen/output/hoarding_labels.csv (the planted cases):
   - on the last day: are the hoarders above the red line (0.8)? how many false alarms?
   - replaying the last 45 days: how many days after hoarding started was each one caught?
   - ablation: rules only vs Isolation Forest only vs both combined.
   Optionally the same checks on a second, independently generated database
   (different holders, different random numbers) that the model never saw.
4. Save artifacts/anomaly.joblib and a readable artifacts/anomaly_metrics.json.
"""

from __future__ import annotations

import argparse
import csv
import json
from datetime import date, datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import sklearn
from sklearn.ensemble import IsolationForest

from app.config import AMBER_SCORE, ANOMALY_FILE, ARTIFACTS_DIR, RED_SCORE
from app.models.anomaly_detector import (ISO_FEATURES, MIN_POINTS, RECENT_DAYS, W_EVIDENCE, W_UNUSUAL,
                                         HoardingDetector, compute_signals, hoarding_evidence)
from training.history import connect, load_holder_series, _frame

VERSION = "iforest-rules-v1"
WINDOW_STEP = 2
REPLAY_DAYS = 45
DEFAULT_LABELS = Path(__file__).resolve().parent.parent / "data_gen" / "output" / "hoarding_labels.csv"

SQL_NATIONAL_PRICE = """
SELECT observed_on AS day, commodity_id, AVG(retail_price) AS price
FROM price_observations WHERE retail_price IS NOT NULL GROUP BY 1, 2
"""


def load_prices(conn) -> dict[str, dict[date, float]]:
    df = _frame(conn, SQL_NATIONAL_PRICE)
    out: dict[str, dict[date, float]] = {}
    for d, c, p in df.itertuples(index=False):
        out.setdefault(c, {})[d] = float(p)
    return out


def price_change_pct(prices: dict[str, dict[date, float]], c: str, days: list[date], end: int) -> float | None:
    """% change of the national average retail price over the checked window (same rule as the backend)."""
    p = prices.get(c, {})
    now, before = p.get(days[end]), p.get(days[max(0, end - RECENT_DAYS)])
    if now is None or before is None or before <= 0:
        return None
    return (now / before - 1.0) * 100.0


def load_labels(path: Path) -> dict[tuple[str, str], dict]:
    if not path.exists():
        raise SystemExit(f"Answer key not found: {path}\nRun  python -m data_gen.generate  (it writes the key) first.")
    with path.open(encoding="utf-8") as f:
        return {(r["licence_no"], r["commodity_id"]): r for r in csv.DictReader(f)}


def training_windows(holders) -> np.ndarray:
    X = []
    for h in holders:
        for end in range(MIN_POINTS, len(h.stock), WINDOW_STEP):
            sig = compute_signals(h.stock, h.outflow, end)
            if sig is not None:
                X.append(sig.iso_vector())
    return np.array(X)


def evaluate(det: HoardingDetector, holders, prices, labels) -> dict:
    days = holders[0].dates
    last = len(days) - 1
    hoarders = {k for k, v in labels.items() if v["is_hoarding"] == "1"}
    innocent = {k for k, v in labels.items() if v["is_hoarding"] == "0"}

    # 1) the last day, three ways (ablation)
    rows, sigs, pcs, meta = [], [], [], []
    for h in holders:
        sig = compute_signals(h.stock, h.outflow, last)
        if sig is not None:
            sigs.append(sig)
            pcs.append(price_change_pct(prices, h.commodity_id, days, last))
            meta.append(h)
    unusual = det.unusualness(sigs)
    for h, sig, pc, u in zip(meta, sigs, pcs, unusual):
        res = det._combine(sig, float(u), pc)
        rows.append(dict(key=(h.licence_no, h.commodity_id), name=h.name, type=h.holder_type,
                         score=res["score"], unusual=float(u),
                         evidence=hoarding_evidence(sig, pc), reasons=res["reasons"]))
    rows.sort(key=lambda r: -r["score"])

    def confusion(flag) -> dict:
        flagged = {r["key"] for r in rows if flag(r)}
        return dict(caught=len(flagged & hoarders), of=len(hoarders),
                    false_alarms=len(flagged - hoarders),
                    innocent_pause_flagged=len(flagged & innocent))
    ablation = {
        f"combined score >= {RED_SCORE} (red)": confusion(lambda r: r["score"] >= RED_SCORE),
        f"combined score >= {AMBER_SCORE} (amber or red)": confusion(lambda r: r["score"] >= AMBER_SCORE),
        "Isolation Forest only (top 2% unusual)": confusion(lambda r: r["unusual"] >= 0.98),
        "rules only (evidence >= 0.7)": confusion(lambda r: r["evidence"] >= 0.7),
    }

    # 2) replay: score every holder on each of the last REPLAY_DAYS days
    first_red: dict[tuple, date] = {}
    for h in holders:
        key = (h.licence_no, h.commodity_id)
        ends = list(range(last - REPLAY_DAYS + 1, last + 1))
        sigs = [compute_signals(h.stock, h.outflow, e) for e in ends]
        keep = [(e, s) for e, s in zip(ends, sigs) if s is not None]
        if not keep:
            continue
        unusual = det.unusualness([s for _, s in keep])
        for (e, sig), u in zip(keep, unusual):
            pc = price_change_pct(prices, h.commodity_id, days, e)
            if det._combine(sig, float(u), pc)["score"] >= RED_SCORE:
                first_red[key] = days[e]
                break
    lags = {}
    for k in hoarders:
        start = date.fromisoformat(labels[k]["window_start"])
        lags[f"{k[0]} {k[1]} ({labels[k]['pattern']})"] = (first_red[k] - start).days if k in first_red else None
    replay_false = sorted(f"{k[0]} {k[1]}" for k in first_red if k not in hoarders)

    return dict(
        holders_scored=len(rows),
        last_day=str(days[last]),
        ablation_last_day=ablation,
        top10_last_day=[dict(licence=r["key"][0], commodity=r["key"][1], name=r["name"], type=r["type"],
                             score=r["score"], planted=labels.get(r["key"], {}).get("pattern", "-"),
                             reasons=r["reasons"]) for r in rows[:10]],
        innocent_pause_scores={f"{k[0]} {k[1]}": next((r["score"] for r in rows if r["key"] == k), None)
                               for k in innocent},
        replay_days=REPLAY_DAYS,
        days_until_red_alert=lags,
        replay_false_alarm_holders=replay_false,
    )


def print_eval(title: str, m: dict) -> None:
    print(f"\n=== {title}: {m['holders_scored']} holder-commodity pairs, last day {m['last_day']} ===")
    for name, c in m["ablation_last_day"].items():
        print(f"  {name:<44} caught {c['caught']}/{c['of']}, false alarms {c['false_alarms']}, "
              f"repairs-pause flagged {c['innocent_pause_flagged']}")
    print("  Top 6 on the last day:")
    for r in m["top10_last_day"][:6]:
        print(f"    {r['score']:.3f}  {r['licence']:<8} {r['commodity']:<6} {r['type']:<13} planted: {r['planted']}")
    print(f"  Innocent pause (repairs) scores: {m['innocent_pause_scores']}")
    print(f"  Days from start of hoarding to first red alert: {m['days_until_red_alert']}")
    print(f"  Non-hoarders that got a red alert at any point in the last {m['replay_days']} days: "
          f"{len(m['replay_false_alarm_holders'])} {m['replay_false_alarm_holders']}")


def main() -> None:
    ap = argparse.ArgumentParser(description="Train the BazaarPulse hoarding detector.")
    ap.add_argument("--database-url", help="override DATABASE_URL")
    ap.add_argument("--labels", type=Path, default=DEFAULT_LABELS, help="answer key CSV from data_gen")
    ap.add_argument("--check-database-url", help="a second database to test on (never used for training)")
    ap.add_argument("--check-labels", type=Path, help="answer key CSV of the second database")
    args = ap.parse_args()

    with connect(args.database_url) as conn:
        holders = load_holder_series(conn)
        prices = load_prices(conn)
    X = training_windows(holders)
    print(f"Loaded {len(holders)} holder-commodity histories; {len(X):,} training windows "
          f"({RECENT_DAYS}-day windows every {WINDOW_STEP} days).")

    iso = IsolationForest(n_estimators=300, max_samples=512, contamination="auto", random_state=0).fit(X)
    reference = np.sort(-iso.score_samples(X))
    # keep ~1000 evenly spaced reference points (enough for a percentile, small file)
    reference = reference[np.linspace(0, len(reference) - 1, min(1000, len(reference))).astype(int)]
    bundle = dict(version=VERSION, iso=iso, reference_scores=reference.tolist())
    det = HoardingDetector(bundle)

    metrics = {"training_data": evaluate(det, holders, prices, load_labels(args.labels))}
    print_eval("Training database", metrics["training_data"])
    if args.check_database_url:
        with connect(args.check_database_url) as conn:
            h2, p2 = load_holder_series(conn), load_prices(conn)
        if not args.check_labels:
            raise SystemExit("--check-labels is required with --check-database-url")
        metrics["unseen_database"] = evaluate(det, h2, p2, load_labels(args.check_labels))
        print_eval("Unseen database (never used for training)", metrics["unseen_database"])

    info = dict(
        version=VERSION,
        trained_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        history=f"{holders[0].dates[0]} to {holders[0].dates[-1]}",
        training_windows=len(X), recent_days=RECENT_DAYS, iso_features=ISO_FEATURES,
        score_formula=f"{W_UNUSUAL} x unusualness (Isolation Forest percentile) + {W_EVIDENCE} x hoarding evidence (rules)",
        red_threshold=RED_SCORE, amber_threshold=AMBER_SCORE, sklearn_version=sklearn.__version__,
        note="Evaluated on SYNTHETIC data with planted hoarders. Catching them shows the pipeline works "
             "as designed; it does not prove real-world accuracy, which needs real cases.",
    )
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(dict(info, **bundle, metrics=metrics), ANOMALY_FILE, compress=3)
    (ARTIFACTS_DIR / "anomaly_metrics.json").write_text(json.dumps(dict(info, metrics=metrics), indent=2,
                                                                   ensure_ascii=False), encoding="utf-8")
    print(f"\nSaved artifacts/anomaly.joblib ({ANOMALY_FILE.stat().st_size / 1024:.0f} KB) and anomaly_metrics.json")


if __name__ == "__main__":
    main()
