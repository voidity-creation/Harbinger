"""
Hoarding detector.

Question it answers: "Which holders have stopped releasing stock to the market
while still holding (or piling up) a lot of it?"

How it works (in plain words)
-----------------------------
For each holder we compare the last RECENT_DAYS days with the holder's OWN normal
behaviour in the BASELINE_DAYS days before that. Comparing a holder with itself
means a small retailer and a big cold storage are judged fairly.

Signals (all relative, so they work for any commodity):
  out_ratio      recent daily sales / normal daily sales        (hoarder: close to 0)
  held_share     share of recent days it actually HAD a normal amount of stock
                 (you cannot hoard what you do not have: an importer waiting for
                 its next ship sells little because it has little)
  window_change  stock at the end vs the start of the checked period
                 (a holder whose stock is clearly falling is releasing it, not hoarding)
  days_no_sale   days since the last stock-out                  (hoarder: many)
  stock_change   stock now vs normal stock level                (hoarder: going up)
  buy_vs_sales   recent buying / normal daily sales             (hoarder: still buying)
  cover_ratio    days of normal sales held now vs normally      (hoarder: much higher)

Two parts give the score (0..1):
  1. Machine learning: an Isolation Forest learned, from every holder's history,
     what normal trading looks like, and says how unusual this holder is now
     (as a percentile: 0.97 = more unusual than 97% of normal cases).
  2. Hoarding evidence (explainable rules): unusual is not the same as hoarding.
     A business closed for repairs is unusual too. Hoarding means sales are
     suppressed while stock was available, AND stock was accumulated, or is still
     being bought, or is held back while prices rise. Only that pattern gives a
     high evidence value.

"Normal" is measured robustly: a typical busy week of the baseline period (75th
percentile of 7-day average sales) and the median stock level. A plain average
would slowly absorb a long-running hoarder's own quiet weeks as "normal".

  score = 0.35 x unusualness + 0.65 x hoarding evidence

Every score comes with human-readable reasons in English and Bangla, because a
regulator must be able to see WHY a holder was flagged before acting.

This file is used both by the API and by training/train_anomaly.py, so training
and serving compute the signals in exactly the same way.
"""

from __future__ import annotations

import logging
import math
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Sequence

import numpy as np

RECENT_DAYS = 21          # the period being checked
BASELINE_MIN_DAYS = 14    # need at least this much normal history before it
BASELINE_MAX_DAYS = 60
MIN_POINTS = RECENT_DAYS + BASELINE_MIN_DAYS

W_UNUSUAL, W_EVIDENCE = 0.35, 0.65

log = logging.getLogger("ai-service")

ISO_FEATURES = ["log_out_ratio", "log_cover_ratio", "log1p_buy_vs_sales", "no_sale_share", "stock_change",
                "held_share", "window_change"]


@dataclass
class Signals:
    out_ratio: float
    days_no_sale: int
    stock_change: float
    buy_vs_sales: float
    cover_now: float
    cover_ratio: float
    stock_now: float
    bought_recent_t: float
    held_share: float
    window_change: float
    days_idle: int = 0          # trailing days with no buying AND no selling (not used by the ML part)

    def iso_vector(self) -> list[float]:
        return [
            math.log(self.out_ratio + 0.01),
            math.log(max(self.cover_ratio, 1e-3)),
            math.log1p(self.buy_vs_sales),
            min(self.days_no_sale, RECENT_DAYS * 2) / RECENT_DAYS,
            max(min(self.stock_change, 5.0), -1.0),
            self.held_share,
            max(min(self.window_change, 5.0), -1.0),
        ]


# ---------------------------------------------------------------------------
# Signals
# ---------------------------------------------------------------------------
def densify(points: Sequence[Any]) -> tuple[list[date], np.ndarray, np.ndarray]:
    """Sort by date and fill missing days (stock carried forward, no sales)."""
    def get(p, name):
        return p.get(name) if isinstance(p, dict) else getattr(p, name)
    rows = sorted(points, key=lambda p: get(p, "date"))
    by_day = {get(p, "date"): p for p in rows}
    first, last = get(rows[0], "date"), get(rows[-1], "date")
    dates, stock, out = [], [], []
    prev_stock = float(get(rows[0], "stock_t"))
    for i in range((last - first).days + 1):
        d = first + timedelta(i)
        p = by_day.get(d)
        if p is not None:
            prev_stock = float(get(p, "stock_t"))
        dates.append(d)
        stock.append(prev_stock)
        out.append(float(get(p, "outflow_t")) if p is not None else 0.0)
    return dates, np.array(stock), np.array(out)


def compute_signals(stock: np.ndarray, out: np.ndarray, end: int | None = None) -> Signals | None:
    """
    Signals for the RECENT_DAYS days ending at index `end` (default: last day).
    Returns None when there is not enough normal history to compare with.
    """
    end = len(stock) - 1 if end is None else end
    r0 = end - RECENT_DAYS + 1
    b0 = max(0, r0 - BASELINE_MAX_DAYS)
    if r0 - b0 < BASELINE_MIN_DAYS:
        return None
    base = out[b0:r0]
    weekly = np.convolve(base, np.ones(7) / 7, mode="valid")       # 7-day average sales
    base_out = float(np.percentile(weekly, 75))                     # a typical busy week
    base_stock = float(np.median(stock[b0:r0]))
    if base_out <= 1e-6 or base_stock <= 1e-6:
        return None                                   # never sold anything: nothing to compare
    rec_out = out[r0:end + 1]
    # inflow = today's stock - yesterday's stock + today's outflow
    inflow = np.maximum(stock[r0:end + 1] - stock[r0 - 1:end] + rec_out, 0.0)
    sold_days = np.nonzero(out[: end + 1] > 0)[0]
    days_no_sale = end - int(sold_days[-1]) if len(sold_days) else end + 1
    idle = 0
    while idle < end and out[end - idle] == 0 and stock[end - idle] == stock[end - idle - 1]:
        idle += 1
    cover_now = stock[end] / base_out
    cover_base = base_stock / base_out
    return Signals(
        out_ratio=float(np.mean(rec_out)) / base_out,
        days_no_sale=int(days_no_sale),
        stock_change=stock[end] / base_stock - 1.0,
        buy_vs_sales=float(np.mean(inflow)) / base_out,
        cover_now=float(cover_now),
        cover_ratio=float(cover_now / cover_base) if cover_base > 0 else 1.0,
        stock_now=float(stock[end]),
        bought_recent_t=float(np.sum(inflow)),
        held_share=float(np.mean(stock[r0:end + 1] >= 0.8 * base_stock)),
        window_change=float(stock[end] / stock[r0 - 1] - 1.0) if stock[r0 - 1] > 1e-6 else 0.0,
        days_idle=int(idle),
    )


def hoarding_evidence(sig: Signals, price_change_pct: float | None) -> float:
    """
    0..1. High only for the hoarding pattern: sales suppressed while stock was
    available, AND (stock accumulated, or still buying, or stock held back while
    prices rise).
    """
    releasing = min(max(-sig.window_change / 0.5, 0.0), 1.0)        # stock down 50%+ in the period -> releasing
    suppression = min(max(1.0 - sig.out_ratio, 0.0), 1.0) * sig.held_share * (1.0 - releasing)
    accumulation = min(max(sig.stock_change / 0.5, 0.0), 1.0)        # +50% stock -> full
    buying = min(max(sig.buy_vs_sales / 0.5, 0.0), 1.0)              # buying at half its normal sales rate -> full
    price = min(max((price_change_pct or 0.0) / 20.0, 0.0), 1.0)    # +20% price -> full
    holding_back = 0.6 * price                                       # sitting on stock while prices rise
    return suppression * max(accumulation, buying, holding_back)


# ---------------------------------------------------------------------------
# Reasons (English + Bangla)
# ---------------------------------------------------------------------------
_BN_DIGITS = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")


def _bn(x: str) -> str:
    return x.translate(_BN_DIGITS)


def _fmt_t(x: float) -> str:
    return f"{x:,.0f}"


def reasons_for(sig: Signals, unusual: float, price_change_pct: float | None) -> tuple[list[str], list[str]]:
    en, bn = [], []
    if sig.days_no_sale >= 7:
        en.append(f"No stock sold for {sig.days_no_sale} days")
        bn.append(_bn(f"{sig.days_no_sale} দিন কোনো মাল বিক্রি হয়নি"))
    elif sig.out_ratio < 0.7:
        if sig.out_ratio > 0.01:
            en.append(f"Selling {1 / sig.out_ratio:.1f}x slower than its own normal")
            bn.append(_bn(f"নিজের স্বাভাবিকের চেয়ে {1 / sig.out_ratio:.1f} গুণ ধীরে বিক্রি"))
        else:
            en.append("Sales almost stopped")
            bn.append("বিক্রি প্রায় বন্ধ")
    if sig.stock_change >= 0.2:
        en.append(f"Stock up {sig.stock_change:.0%} vs its normal level ({_fmt_t(sig.stock_now)} t now)")
        bn.append(_bn(f"মজুদ স্বাভাবিকের চেয়ে {sig.stock_change * 100:.0f}% বেশি (এখন {_fmt_t(sig.stock_now)} টন)"))
    if sig.out_ratio < 0.5 and sig.buy_vs_sales >= 0.3:
        en.append(f"Kept buying ({_fmt_t(sig.bought_recent_t)} t in {RECENT_DAYS} days) while selling little")
        bn.append(_bn(f"কম বিক্রি করেও {RECENT_DAYS} দিনে {_fmt_t(sig.bought_recent_t)} টন কিনেছে"))
    if sig.cover_now >= 30 and sig.out_ratio < 0.5:
        en.append(f"Holds {sig.cover_now:.0f} days of its normal sales")
        bn.append(_bn(f"নিজের স্বাভাবিক বিক্রির {sig.cover_now:.0f} দিনের মাল মজুদ"))
    if price_change_pct is not None and price_change_pct >= 5:
        en.append(f"Market price up {price_change_pct:.0f}% in the same period")
        bn.append(_bn(f"একই সময়ে বাজারদর {price_change_pct:.0f}% বেড়েছে"))
    if unusual >= 0.95:
        pct = min(int(unusual * 100), 99)
        en.append(f"More unusual than {pct}% of normal trading patterns")
        bn.append(_bn(f"স্বাভাবিক লেনদেনের {pct}% এর চেয়ে অস্বাভাবিক"))
    if sig.days_idle >= 7:
        en.append(f"No buying or selling at all for {sig.days_idle} days: could be a pause (e.g. repairs), "
                  "check before acting")
        bn.append(_bn(f"{sig.days_idle} দিন কোনো কেনাবেচা নেই: সাময়িক বিরতি (যেমন মেরামত) হতে পারে, "
                      "ব্যবস্থা নেওয়ার আগে যাচাই করুন"))
    if not en:
        en.append("No clear hoarding signal")
        bn.append("মজুদদারির স্পষ্ট লক্ষণ নেই")
    return en, bn


# ---------------------------------------------------------------------------
# The detector used by the API
# ---------------------------------------------------------------------------
class HoardingDetector:
    def __init__(self, bundle: dict | None):
        self.bundle = bundle
        self.iso = bundle["iso"] if bundle else None
        # sorted Isolation Forest scores of the training windows, to turn a raw score into a percentile
        self.ref = np.asarray(bundle["reference_scores"]) if bundle else None
        self.version = bundle["version"] if bundle else "rules-only"

    @property
    def is_trained(self) -> bool:
        return self.iso is not None

    def unusualness(self, sigs: Sequence[Signals]) -> np.ndarray:
        """Percentile of each holder's Isolation Forest score among normal training windows."""
        if not self.is_trained:
            return np.full(len(sigs), 0.5)          # unknown: neutral
        if len(sigs) == 0:
            return np.zeros(0)
        raw = -self.iso.score_samples(np.array([s.iso_vector() for s in sigs]))   # higher = more unusual
        return np.searchsorted(self.ref, raw, side="right") / len(self.ref)

    def score_many(self, sigs: Sequence[Signals], price_change_pct: float | None) -> list[dict]:
        """Score many holders at once (one Isolation Forest call: much faster)."""
        return [self._combine(s, float(u), price_change_pct) for s, u in zip(sigs, self.unusualness(sigs))]

    def score_one(self, sig: Signals, price_change_pct: float | None) -> dict:
        return self.score_many([sig], price_change_pct)[0]

    def _combine(self, sig: Signals, unusual: float, price_change_pct: float | None) -> dict:
        evidence = hoarding_evidence(sig, price_change_pct)
        score = round(min(max(W_UNUSUAL * unusual + W_EVIDENCE * evidence, 0.0), 1.0), 3)
        en, bn = reasons_for(sig, unusual, price_change_pct)
        return dict(score=score, reasons=en, reasons_bn=bn,
                    signals=dict(unusualness=round(unusual, 3), hoarding_evidence=round(evidence, 3),
                                 out_ratio=round(sig.out_ratio, 3), days_no_sale=sig.days_no_sale,
                                 stock_change=round(sig.stock_change, 3), buy_vs_sales=round(sig.buy_vs_sales, 3),
                                 held_share=round(sig.held_share, 2),
                                 window_change=round(sig.window_change, 3), cover_days=round(sig.cover_now, 1)))

    def score_holders(self, series_list: Sequence[Sequence[Any]], price_change_pct: float | None) -> list[dict]:
        """One result per input series, in the same order."""
        results: list[dict | None] = [None] * len(series_list)
        ready, idx = [], []
        for i, points in enumerate(series_list):
            if len(points) == 0:
                results[i] = _not_enough(0)
                continue
            dates, stock, out = densify(points)
            sig = compute_signals(stock, out)
            if sig is None:
                results[i] = _not_enough(len(dates))
            else:
                ready.append(sig)
                idx.append(i)
        for i, res in zip(idx, self.score_many(ready, price_change_pct)):
            results[i] = res
        if len(ready) >= 10 and sum(sig.days_idle >= 3 for sig in ready) > 0.5 * len(ready):
            log.warning("Most holders show no buying or selling in the last 3+ days. Is the data up to date? "
                        "The backend should use the last day that has movements as 'today'.")
        return results


def _not_enough(n_days: int) -> dict:
    return dict(score=0.0,
                reasons=[f"Not enough sales history to judge ({n_days} days; needs {MIN_POINTS} with some sales)"],
                reasons_bn=[_bn(f"বিচার করার মতো যথেষ্ট বিক্রির তথ্য নেই ({n_days} দিন; দরকার {MIN_POINTS} দিন)")],
                signals=None)
