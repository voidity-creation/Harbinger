"""Small made-up histories used by the tests (no database needed)."""

from __future__ import annotations

import random
from datetime import date, timedelta

START = date(2026, 9, 1)


def supply_history(days: int = 90, stock_t: float = 300_000, demand: float = 10_000,
                   pipeline_t: float = 50_000, daily_change_t: float = 0.0, seed: int = 1) -> list[dict]:
    rng = random.Random(seed)
    out = []
    for i in range(days):
        out.append(dict(date=START + timedelta(i), stock_t=max(stock_t + daily_change_t * i + rng.uniform(-2000, 2000), 0),
                        daily_demand_t=demand, pipeline_t=pipeline_t, price=60 + rng.uniform(-1, 1)))
    return out


def holder_series(kind: str, days: int = 90, seed: int = 1) -> list[dict]:
    """kind: normal | hoarder | pause | importer"""
    rng = random.Random(seed)
    stock, rows = 1000.0, []
    for i in range(days):
        late = i >= days - 21
        if kind == "hoarder" and late:
            out, buy = 0.0, 80.0
        elif kind == "pause" and i >= days - 14:
            out, buy = 0.0, 0.0
        elif kind == "importer":
            buy = 3000.0 if i in (30, days - 18) else 0.0       # two ship arrivals
            out = stock * 0.08
        else:
            out, buy = 50 * rng.uniform(0.6, 1.4), 50 * rng.uniform(0.6, 1.4)
        stock = max(stock + buy - out, 0.0)
        rows.append(dict(date=START + timedelta(i), stock_t=round(stock, 2), outflow_t=round(out, 2)))
    return rows
