"""
Reads daily history from PostgreSQL for training.

The SQL here is also the reference for the backend (Person A): the history the
backend sends to POST /forecast and POST /anomaly/score should be built the same
way, so the models see the same kind of numbers in production as in training.
See ai-service/README.md, section "For the backend".

Dates are Bangladesh calendar days: (created_at AT TIME ZONE 'Asia/Dhaka')::date.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import date

import numpy as np
import pandas as pd
import psycopg

from app.models.forecaster import Series
from data_gen.generate import DEFAULT_DB_URL, load_env

# Net stock change per Bangladesh day, commodity and division
SQL_DAILY_NET = """
SELECT (m.created_at AT TIME ZONE 'Asia/Dhaka')::date AS day,
       m.commodity_id,
       d.division_id,
       SUM(CASE WHEN m.direction = 'in' THEN m.qty_t ELSE -m.qty_t END) AS net_t
FROM   stock_movements m
JOIN   holders   h ON h.holder_id   = m.holder_id
JOIN   districts d ON d.district_id = h.district_id
GROUP  BY 1, 2, 3
"""

# Import pipeline on each day: letters of credit opened but not yet arrived.
# (Cancelled LCs are left out completely, because the schema does not record when
#  they were cancelled. Small distortion, documented in the README.)
SQL_DAILY_PIPELINE = """
SELECT g.day::date AS day, s.commodity_id, SUM(s.qty_t) AS pipeline_t
FROM   generate_series(%(start)s::date, %(end)s::date, interval '1 day') AS g(day)
JOIN   import_shipments s
       ON s.lc_opened_on <= g.day::date AND s.expected_arrival > g.day::date
      AND s.status <> 'cancelled'
GROUP  BY 1, 2
"""

# Average retail price per day (national and per division)
SQL_DAILY_PRICE = """
SELECT observed_on AS day, commodity_id, division_id, AVG(retail_price) AS price
FROM   price_observations
WHERE  retail_price IS NOT NULL
GROUP  BY 1, 2, 3
"""

# Daily stock in / out per holder and commodity (for the hoarding detector)
SQL_HOLDER_DAILY = """
SELECT (m.created_at AT TIME ZONE 'Asia/Dhaka')::date AS day,
       m.holder_id, m.commodity_id,
       SUM(CASE WHEN m.direction = 'in'  THEN m.qty_t ELSE 0 END) AS in_t,
       SUM(CASE WHEN m.direction = 'out' THEN m.qty_t ELSE 0 END) AS out_t
FROM   stock_movements m
GROUP  BY 1, 2, 3
"""

SQL_HOLDERS = "SELECT holder_id, licence_no, holder_type, name FROM holders"
SQL_COMMODITIES = "SELECT commodity_id, daily_demand_t FROM commodities ORDER BY commodity_id"


def connect(url: str | None = None) -> psycopg.Connection:
    load_env()
    return psycopg.connect(url or os.environ.get("DATABASE_URL", DEFAULT_DB_URL))


def _frame(conn, sql: str, params: dict | None = None) -> pd.DataFrame:
    with conn.cursor() as cur:
        cur.execute(sql, params or {})
        cols = [c.name for c in cur.description]
        return pd.DataFrame(cur.fetchall(), columns=cols)


@dataclass
class SupplySeries:
    commodity_id: str
    division_id: int | None   # None = national
    series: Series


def load_supply_series(conn) -> list[SupplySeries]:
    """
    One daily series per commodity for the whole country, plus one per
    commodity and division.

    Division demand is not stored in the database, so for training a division's
    demand = national demand x the division's average share of national stock.
    Division series have no pipeline (imports are counted nationally).
    """
    net = _frame(conn, SQL_DAILY_NET)
    if net.empty:
        raise SystemExit("stock_movements is empty. Run  python -m data_gen.generate  first.")
    net["net_t"] = net["net_t"].astype(float)
    start, end = net["day"].min(), net["day"].max()
    days = pd.date_range(start, end, freq="D").date
    pipe = _frame(conn, SQL_DAILY_PIPELINE, {"start": start, "end": end})
    price = _frame(conn, SQL_DAILY_PRICE)
    price["price"] = price["price"].astype(float)
    demand = {c: float(v) for c, v in _frame(conn, SQL_COMMODITIES).itertuples(index=False)}

    out: list[SupplySeries] = []
    for c, dem in demand.items():
        nc = net[net.commodity_id == c]
        if nc.empty:
            continue
        nat_stock = nc.groupby("day")["net_t"].sum().reindex(days, fill_value=0.0).cumsum()
        nat_pipe = (pipe[pipe.commodity_id == c].set_index("day")["pipeline_t"].astype(float)
                    .reindex(days, fill_value=0.0))
        pc = price[price.commodity_id == c]
        nat_price = pc.groupby("day")["price"].mean().reindex(days).ffill()
        out.append(SupplySeries(c, None, _make(days, nat_stock.values, nat_pipe.values,
                                               nat_price.values, dem)))
        for div, g in nc.groupby("division_id"):
            stock = g.groupby("day")["net_t"].sum().reindex(days, fill_value=0.0).cumsum().values
            share = float(np.mean(stock) / max(np.mean(nat_stock.values), 1e-9))
            if share <= 0.001:
                continue
            dprice = pc[pc.division_id == div].set_index("day")["price"].reindex(days).ffill().values
            out.append(SupplySeries(c, int(div), _make(days, stock, np.zeros(len(days)), dprice, dem * share)))
    return out


def _make(days, stock, pipeline, price, demand) -> Series:
    return Series(dates=list(days), dos=(np.asarray(stock) + np.asarray(pipeline)) / demand,
                  pipeline_dos=np.asarray(pipeline) / demand,
                  price=np.asarray(price, dtype=float), demand_t=float(demand))


@dataclass
class HolderSeries:
    holder_id: int
    commodity_id: str
    licence_no: str
    holder_type: str
    name: str
    dates: list[date]
    stock: np.ndarray       # end-of-day stock, tonnes
    outflow: np.ndarray     # tonnes sold / moved out that day


def load_holder_series(conn) -> list[HolderSeries]:
    """Daily stock and outflow for every holder and commodity it trades."""
    df = _frame(conn, SQL_HOLDER_DAILY)
    for col in ("in_t", "out_t"):
        df[col] = df[col].astype(float)
    holders = _frame(conn, SQL_HOLDERS).set_index("holder_id")
    days = pd.date_range(df["day"].min(), df["day"].max(), freq="D").date
    out = []
    for (hid, c), g in df.groupby(["holder_id", "commodity_id"]):
        g = g.set_index("day")[["in_t", "out_t"]].reindex(days, fill_value=0.0)
        stock = (g["in_t"] - g["out_t"]).cumsum().values
        h = holders.loc[hid]
        out.append(HolderSeries(int(hid), c, h.licence_no, h.holder_type, h["name"], list(days),
                                stock, g["out_t"].values))
    return out
