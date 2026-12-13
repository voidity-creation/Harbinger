"""Checks for the synthetic data generator. Run from ai-service/:  python -m pytest tests/test_data_gen.py"""

from collections import defaultdict
from datetime import date

import pytest

from data_gen import config as C
from data_gen.generate import build

END = date(2026, 12, 12)


@pytest.fixture(scope="module")
def data():
    return build(days=180, end=END, seed=C.RANDOM_SEED)


def test_same_seed_gives_same_data(data):
    again = build(days=180, end=END, seed=C.RANDOM_SEED)
    assert again["movements"][:500] == data["movements"][:500]
    assert again["labels"] == data["labels"]


def test_stock_never_goes_negative(data):
    # the database trigger would reject the whole load if this failed
    stock = defaultdict(float)
    for m in data["movements"]:
        key = (m["holder_key"], m["commodity_id"])
        stock[key] += m["qty_t"] if m["direction"] == "in" else -m["qty_t"]
        assert stock[key] >= -1e-6, f"negative stock for {key} at {m['created_at']}"


def test_quantities_and_lengths_fit_the_schema(data):
    for m in data["movements"]:
        assert m["qty_t"] > 0 and len(m["lot_code"]) <= 30
        assert m["party_name"] is None or len(m["party_name"]) <= 120
    for h in data["holders"]:
        assert len(h["name"]) <= 120 and 1 <= h["district_id"] <= 64
    for n in data["news"]:
        assert len(n["headline"]) <= 400 and 0 <= n["confidence"] <= 1
    assert len({h["licence_no"] for h in data["holders"]}) == len(data["holders"])
    assert len({s["lc_no"] for s in data["shipments"]}) == len(data["shipments"])


def test_demo_holder_exists(data):
    assert data["holders"][0]["licence_no"] == C.DEMO_HOLDER["licence_no"]
    assert C.DEMO_HOLDER["licence_no"] not in {x["licence_no"] for x in data["labels"]}  # demo trader stays clean


def test_national_stock_is_plausible(data):
    for c, p in C.COMMODITIES.items():
        days = [t / p["daily_demand_t"] for t in data["national"][c]]
        assert 10 < min(days) and max(days) < 100, (c, min(days), max(days))


def test_shipments_are_consistent(data):
    sc = data["scenario"]
    for s in data["shipments"]:
        assert s["expected_arrival"] >= s["lc_opened_on"]
        if s["status"] == "arrived":
            assert s["expected_arrival"] <= sc.end
        if s["status"] in ("in_transit", "contracted"):
            assert s["expected_arrival"] > sc.end
    banned = [s for s in data["shipments"] if s["commodity_id"] == C.SHOCK["commodity"]
              and s["origin_country"] == C.SHOCK["country"] and s["lc_opened_on"] >= sc.shock_day]
    assert banned == [], "no new LCs from the banning country after the ban"


def test_prices_unique_and_rise_after_shock(data):
    keys = [(p["commodity_id"], p["division_id"], p["observed_on"], p["source"]) for p in data["prices"]]
    assert len(keys) == len(set(keys))
    sc, c = data["scenario"], C.SHOCK["commodity"]
    before = [p["retail_price"] for p in data["prices"] if p["commodity_id"] == c and p["observed_on"] < sc.shock_day][-40:]
    after = [p["retail_price"] for p in data["prices"] if p["commodity_id"] == c and p["observed_on"] > sc.shock_day][:40]
    assert sum(after) / len(after) > 1.15 * sum(before) / len(before)


def test_hoarders_stop_selling_and_legit_pause_goes_quiet(data):
    by_lic = {h["licence_no"]: h["key"] for h in data["holders"]}
    for lab in data["labels"]:
        key = by_lic[lab["licence_no"]]
        window = [m for m in data["movements"] if m["holder_key"] == key and m["commodity_id"] == lab["commodity_id"]
                  and m["created_at"].date() >= lab["window_start"]]
        outs = sum(m["qty_t"] for m in window if m["direction"] == "out")
        ins = sum(m["qty_t"] for m in window if m["direction"] == "in")
        if lab["pattern"] == "stop_outflow":
            assert outs == 0 and ins > 0
        elif lab["pattern"] == "trickle":
            assert ins > 2 * outs
        else:
            assert window == []
