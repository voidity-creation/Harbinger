"""
BazaarPulse synthetic data generator.

Fills the empty BazaarPulse tables with about 6 months of realistic, fully
invented data, calibrated to the national planning figures in config.py:

    holders            ~180 businesses across all 8 divisions
    stock_movements    the append-only ledger (opening balances, daily in/out)
    import_shipments   letters of credit, with arrivals feeding importers
    price_observations daily wholesale + retail prices per division
    citizen_reports    anonymous "I paid too much" reports
    news_events        headlines, including the planted onion export ban

It does NOT fill users (passwords must be hashed by the backend's
seed-users script), forecasts or alerts (those are AI output).

It also writes data_gen/output/hoarding_labels.csv: the holders that were made
to hoard on purpose. That is the answer key for testing the hoarding detector.

Usage (run from the ai-service/ folder):
    python -m data_gen.generate                # write to the database in DATABASE_URL
    python -m data_gen.generate --reset        # wipe earlier generated data first
    python -m data_gen.generate --csv          # only write CSV files, no database
    python -m data_gen.generate --days 120 --end-date 2026-12-12 --seed 7
"""

from __future__ import annotations

import argparse
import csv
import math
import os
import random
import sys
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path

from . import config as C

TZ = timezone(timedelta(hours=C.UTC_OFFSET_HOURS))
OUTPUT_DIR = Path(__file__).resolve().parent / "output"
DEFAULT_DB_URL = "postgresql://bazaarpulse:bazaarpulse_dev@localhost:5432/bazaarpulse"

# district_id ranges per division, exactly as in database/seed/01_reference_data.sql
DIVISION_DISTRICTS = {1: range(1, 14), 2: range(14, 25), 3: range(25, 33), 4: range(33, 43),
                      5: range(43, 49), 6: range(49, 53), 7: range(53, 61), 8: range(61, 65)}
DISTRICT_DIVISION = {d: div for div, ds in DIVISION_DISTRICTS.items() for d in ds}
DISTRICT_NAMES = {1: "Dhaka", 3: "Narayanganj", 6: "Munshiganj", 9: "Faridpur", 14: "Chattogram",
                  25: "Rajshahi", 28: "Chapai Nawabganj", 29: "Pabna", 33: "Khulna", 35: "Satkhira",
                  36: "Jashore", 43: "Barishal", 49: "Sylhet", 53: "Rangpur", 54: "Dinajpur",
                  61: "Mymensingh"}

CT = 100  # quantities are tracked in hundredths of a tonne (integers), so no rounding drift


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------
def seasonal(table: list[float], d: date) -> float:
    """Value for date d, linearly interpolated between the 15th of each month."""
    if d.day >= 15:
        a = date(d.year, d.month, 15)
        b = date(d.year + (d.month == 12), d.month % 12 + 1, 15)
    else:
        b = date(d.year, d.month, 15)
        a = date(d.year - (d.month == 1), (d.month - 2) % 12 + 1, 15)
    f = (d - a).days / (b - a).days
    return table[a.month - 1] * (1 - f) + table[b.month - 1] * f


def at(d: date, hour: int, minute: int) -> datetime:
    return datetime.combine(d, time(hour, minute), tzinfo=TZ)


def poisson(rng: random.Random, lam: float) -> int:
    limit, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= rng.random()
        if p <= limit:
            return k
        k += 1


def tonnes(ct: int) -> float:
    return round(ct / CT, 2)


def ramp(days_in: float, length: float) -> float:
    return max(0.0, min(1.0, days_in / length))


# ---------------------------------------------------------------------------
# National picture
# ---------------------------------------------------------------------------
class Scenario:
    def __init__(self, start: date, end: date):
        self.start, self.end = start, end
        self.days = [start + timedelta(i) for i in range((end - start).days + 1)]
        self.shock_day = end - timedelta(C.SHOCK["days_before_end"])
        self.warning_day = self.shock_day - timedelta(C.SHOCK["early_warning_days"])
        self.duty_day = end - timedelta(60)

    def importer_days(self, c: str) -> float:
        p = C.COMMODITIES[c]
        return p["import_share"] * p["importer_dwell"]

    def normal_stock_days(self, c: str, d: date) -> float:
        return seasonal(C.SEASONAL_STOCK_DAYS[c], d)

    def shock_mult(self, c: str, d: date) -> float:
        if c != C.SHOCK["commodity"] or d < self.shock_day:
            return 1.0
        r = ramp((d - self.shock_day).days, C.SHOCK["drawdown_ramp_days"])
        return 1.0 - C.SHOCK["stock_drawdown"] * r

    def tracker_target_days(self, c: str, d: date) -> float:
        """Stock days held by non-importers (cold storages, wholesalers, retailers)."""
        return max(self.normal_stock_days(c, d) - self.importer_days(c), 4.0) * self.shock_mult(c, d)


# ---------------------------------------------------------------------------
# Holders
# ---------------------------------------------------------------------------
def make_holders(rng: random.Random, sc: Scenario) -> list[dict]:
    holders: list[dict] = []
    used_names, used_lic = {C.DEMO_HOLDER["name"]}, {C.DEMO_HOLDER["licence_no"]}

    def new_name(htype: str) -> str:
        while True:
            n = f"{rng.choice(C.NAME_PARTS)} {rng.choice(C.NAME_SUFFIX[htype])}"
            if n in used_names:
                n = f"{n} {rng.randint(2, 9)}"
            if n not in used_names:
                used_names.add(n)
                return n

    def new_licence(htype: str) -> str:
        prefix = {"cold_storage": "CS", "importer": "IM", "wholesaler": "WH", "retailer": "RT"}[htype]
        while True:
            lic = f"{prefix}-{rng.randint(1000, 9999)}"
            if lic not in used_lic:
                used_lic.add(lic)
                return lic

    def add(htype: str, district: int, comms: list[str], name: str | None = None,
            licence: str | None = None, capacity: float | None = None) -> None:
        div = DISTRICT_DIVISION[district]
        h = dict(key=len(holders), name=name or new_name(htype), licence_no=licence or new_licence(htype),
                 holder_type=htype, district_id=district, division_id=div,
                 address_line=f"Holding {rng.randint(1, 250)}, Ward {rng.randint(1, 30)}",
                 phone=None,  # left empty on purpose: random phone numbers could belong to real people
                 is_verified=rng.random() < 0.85,
                 created_at=at(sc.start - timedelta(rng.randint(200, 900)), rng.randint(9, 17), rng.randint(0, 59)),
                 capacity_t=capacity, bin_no=None, market_name=None, shop_size=None,
                 commodities=comms, size=rng.lognormvariate(0, 0.6))
        if htype == "importer":
            h["bin_no"] = f"BIN{rng.randint(100000000, 999999999)}"
        elif htype == "wholesaler":
            markets = C.WHOLESALE_MARKETS.get(district)
            h["market_name"] = rng.choice(markets) if markets else f"{DISTRICT_NAMES.get(district, 'Sadar')} Bazar"
        elif htype == "retailer":
            h["shop_size"] = rng.choices(["small", "medium", "large"], [0.5, 0.35, 0.15])[0]
        holders.append(h)

    dh = C.DEMO_HOLDER
    add(dh["holder_type"], dh["district_id"], list(dh["commodities"]), dh["name"], dh["licence_no"], dh["capacity_t"])
    holders[-1]["is_verified"] = True

    types, mix = list(C.TYPE_MIX), list(C.TYPE_MIX.values())
    for div, n in C.HOLDERS_PER_DIVISION.items():
        districts = list(DIVISION_DISTRICTS[div])
        for _ in range(n):
            htype = rng.choices(types, mix)[0]
            district = districts[0] if rng.random() < 0.5 else rng.choice(districts)
            if htype == "cold_storage":
                comms = ["onion"]
            elif htype == "wholesaler":
                comms = sorted(rng.sample(["onion", "oil", "sugar"], rng.choices([1, 2, 3], [0.45, 0.35, 0.20])[0]))
            else:
                comms = ["onion", "oil", "sugar"]
            add(htype, district, comms)

    for district, comms in C.IMPORTERS:
        add("importer", district, list(comms))
    return holders


def assign_weights(holders: list[dict]) -> None:
    """w[c] = share of the non-imported national stock (and daily sales) a holder carries."""
    for c in C.COMMODITIES:
        shares = C.TYPE_SHARE[c]
        groups: dict[str, list[dict]] = {}
        for h in holders:
            if c in h["commodities"] and h["holder_type"] != "importer":
                groups.setdefault(h["holder_type"], []).append(h)
        total_share = sum(shares.get(t, 0) for t in groups)
        for t, hs in groups.items():
            size_sum = sum(h["size"] for h in hs)
            for h in hs:
                h.setdefault("w", {})[c] = shares.get(t, 0) / total_share * h["size"] / size_sum
        imps = [h for h in holders if h["holder_type"] == "importer" and c in h["commodities"]]
        size_sum = sum(h["size"] for h in imps)
        for h in imps:
            h.setdefault("w", {})[c] = h["size"] / size_sum


def pick_hoarders(rng: random.Random, holders: list[dict], sc: Scenario) -> list[dict]:
    picked, used = [], {0}  # never the demo holder
    for spec in C.HOARDERS:
        c = spec["commodity"]
        pool = [h for h in holders if h["key"] not in used and h["holder_type"] == spec["holder_type"]
                and h["division_id"] == spec["division_id"] and c in h["commodities"]]
        if not pool:  # fall back to any division
            pool = [h for h in holders if h["key"] not in used and h["holder_type"] == spec["holder_type"]
                    and c in h["commodities"]]
        pool.sort(key=lambda h: -h["w"][c])
        h = rng.choice(pool[: max(1, len(pool) // 2)])  # a larger-than-average holder
        used.add(h["key"])
        start = sc.end - timedelta(spec["start_days_before_end"])
        picked.append(dict(spec, holder_key=h["key"], window_start=start))
    return picked


# ---------------------------------------------------------------------------
# Import shipments
# ---------------------------------------------------------------------------
def make_shipments(rng: random.Random, sc: Scenario, holders: list[dict]) -> list[dict]:
    rows, counter = [], 0
    shock_c, shock_country = C.SHOCK["commodity"], C.SHOCK["country"]
    for c, p in C.COMMODITIES.items():
        need = p["daily_demand_t"] * p["import_share"]
        routes = C.IMPORT_ROUTES[c]
        importers = [h for h in holders if h["holder_type"] == "importer" and c in h["commodities"]]
        max_lead = max(r["lead"][1] for r in routes)
        budget = rng.uniform(0, need * 5)
        d = sc.start - timedelta(max_lead)
        while d <= sc.end:
            after_ban = c == shock_c and d >= sc.shock_day
            # after the ban, importers scramble for other sources and can only book part of the need
            budget += need * rng.uniform(0.85, 1.15) * (C.SHOCK["import_recovery"] if after_ban else 1)
            live = [r for r in routes if not (after_ban and r["country"] == shock_country)]
            while True:
                r = rng.choices(live, [x["weight"] for x in live])[0]
                qty = rng.uniform(*r["lot_t"])
                if qty > budget:
                    break
                budget -= qty
                lead = rng.randint(*r["lead"])
                arrival = d + timedelta(lead)
                if arrival < sc.start:
                    continue
                counter += 1
                imp = rng.choices(importers, [h["size"] for h in importers])[0]
                status = _shipment_status(rng, sc, c, r["country"], d, arrival)
                rows.append(dict(lc_no=f"LC-{d:%y%m}-{c[:2].upper()}{counter:05d}", qty_t=round(qty, 2),
                                 origin_country=r["country"], lc_opened_on=d, expected_arrival=arrival,
                                 status=status, importer_key=imp["key"], commodity_id=c))
            d += timedelta(1)
    return rows


def _shipment_status(rng, sc: Scenario, c: str, country: str, opened: date, arrival: date) -> str:
    banned = (c == C.SHOCK["commodity"] and country == C.SHOCK["country"]
              and opened <= sc.shock_day < arrival)
    if banned or rng.random() < C.CANCEL_RATE:
        return "cancelled"
    if arrival <= sc.end:
        return "arrived"
    return "in_transit" if opened <= sc.end - timedelta(5) else "contracted"


# ---------------------------------------------------------------------------
# Stock ledger
# ---------------------------------------------------------------------------
def make_movements(rng: random.Random, sc: Scenario, holders: list[dict], hoarders: list[dict],
                   shipments: list[dict]) -> tuple[list[dict], dict]:
    """Returns (movement rows, national stock in tonnes per commodity per day)."""
    rows: list[dict] = []
    national = {c: [0.0] * len(sc.days) for c in C.COMMODITIES}
    hoard_by_pair = {(x["holder_key"], x["commodity"]): x for x in hoarders}
    by_type: dict[tuple[str, str], list[dict]] = {}
    for h in holders:
        for c in h["commodities"]:
            by_type.setdefault((h["holder_type"], c), []).append(h)
    arrivals: dict[tuple[int, str], dict[date, list[dict]]] = {}
    for s in shipments:
        if s["status"] == "arrived":
            arrivals.setdefault((s["importer_key"], s["commodity_id"]), {}).setdefault(s["expected_arrival"], []).append(s)

    def lot(d: date) -> str:
        return f"LOT-{d:%y%m}-{rng.randint(1000, 9999)}"

    def party_in(h: dict, c: str) -> str:
        if h["holder_type"] == "cold_storage":
            return f"Farmers / faria, {DISTRICT_NAMES.get(h['district_id'], 'local')} area"
        src = by_type.get(("importer", c), []) + by_type.get(("cold_storage", c), [])
        if h["holder_type"] == "retailer":
            src = [x for x in by_type.get(("wholesaler", c), []) if x["division_id"] == h["division_id"]] or src
        return rng.choice(src)["name"]

    def party_out(h: dict, c: str) -> str:
        if h["holder_type"] == "retailer":
            return "Walk-in customers"
        if h["holder_type"] == "wholesaler" and rng.random() < 0.5:
            return "Retail buyers"
        nxt = "retailer" if h["holder_type"] == "wholesaler" else "wholesaler"
        cands = [x for x in by_type.get((nxt, c), []) if x["division_id"] == h["division_id"]] \
            or by_type.get((nxt, c), [])
        return rng.choice(cands)["name"]

    for h in holders:
        for c in h["commodities"]:
            demand = C.COMMODITIES[c]["daily_demand_t"]
            w = h["w"][c]
            hoard = hoard_by_pair.get((h["key"], c))
            is_imp = h["holder_type"] == "importer"
            act = C.ACTIVITY[h["holder_type"]]

            if is_imp:
                open_t = w * sc.importer_days(c) * demand * rng.uniform(0.8, 1.2)
            else:
                open_t = w * sc.tracker_target_days(c, sc.start) * demand * rng.uniform(0.9, 1.1)
            stock = int(open_t * CT)
            last_lot = lot(sc.start)
            rows.append(dict(lot_code=last_lot, direction="in", qty_t=tonnes(stock), party_name="Opening balance",
                             note="Opening balance (synthetic data start)", created_at=at(sc.start, 7, 0),
                             holder_key=h["key"], commodity_id=c))
            cap = int((h["capacity_t"] or 1e12) * CT)
            if h["holder_type"] == "cold_storage" and h["capacity_t"] is None:
                peak = max(w * sc.tracker_target_days(c, d) * demand for d in sc.days)
                h["capacity_t"] = round(max(peak * rng.uniform(1.3, 1.7), open_t * 1.2), -1)
                cap = int(h["capacity_t"] * CT)
            last_out = sc.start
            national[c][0] += stock / CT

            for i, d in enumerate(sc.days[1:], start=1):
                in_window = hoard is not None and d >= hoard["window_start"]
                pattern = hoard["pattern"] if in_window else None
                if pattern == "legit_pause" or rng.random() > act:
                    national[c][i] += stock / CT
                    continue

                if is_imp:
                    for s in arrivals.get((h["key"], c), {}).get(d, []):
                        q = int(s["qty_t"] * CT)
                        last_lot = lot(d)
                        rows.append(dict(lot_code=last_lot, direction="in", qty_t=tonnes(q),
                                         party_name=f"{s['lc_no']} ({s['origin_country']})",
                                         note=f"Arrived under {s['lc_no']}",
                                         created_at=at(d, rng.randint(7, 10), rng.randint(0, 59)),
                                         holder_key=h["key"], commodity_id=c))
                        stock += q
                    dwell = C.COMMODITIES[c]["importer_dwell"]
                    out = int(stock * min(1.0, (d - last_out).days / dwell) * rng.lognormvariate(0, 0.2))
                    in_q = 0
                else:
                    out = int(w * demand * (d - last_out).days * rng.lognormvariate(0, 0.25) * CT)
                    target = w * sc.tracker_target_days(c, d) * demand
                    if pattern in ("stop_outflow", "trickle"):
                        out = int(out * hoard["out_factor"])
                        normal = w * max(sc.normal_stock_days(c, d) - sc.importer_days(c), 4.0) * demand
                        target = normal * (1 + (hoard["buy_factor"] - 1) * ramp((d - hoard["window_start"]).days + 1, 7))
                    out = min(out, stock)
                    gap = target * CT - (stock - out)
                    in_q = int(gap * rng.uniform(0.7, 1.15)) if gap > 0 and rng.random() < 0.85 else 0
                    in_q = max(0, min(in_q, cap - (stock - out)))

                out = min(out, stock)
                if in_q >= 5:
                    last_lot = lot(d)
                    rows.append(dict(lot_code=last_lot, direction="in", qty_t=tonnes(in_q), party_name=party_in(h, c),
                                     note=None, created_at=at(d, rng.randint(8, 11), rng.randint(0, 59)),
                                     holder_key=h["key"], commodity_id=c))
                    stock += in_q
                if out >= 5:
                    rows.append(dict(lot_code=last_lot, direction="out", qty_t=tonnes(out), party_name=party_out(h, c),
                                     note=None, created_at=at(d, rng.randint(12, 18), rng.randint(0, 59)),
                                     holder_key=h["key"], commodity_id=c))
                    stock -= out
                    last_out = d
                national[c][i] += stock / CT

    rows.sort(key=lambda r: (r["created_at"], r["direction"] == "out"))
    return rows, national


# ---------------------------------------------------------------------------
# Prices, citizen reports, news
# ---------------------------------------------------------------------------
def make_prices(rng: random.Random, sc: Scenario, national: dict) -> tuple[list[dict], dict]:
    rows, retail_lookup = [], {}
    pre_shock = [i for i, d in enumerate(sc.days) if d < sc.shock_day]
    for c, p in C.COMMODITIES.items():
        demand = p["daily_demand_t"]
        actual = [national[c][i] / demand for i in range(len(sc.days))]
        smooth = [sum(actual[max(0, i - 6): i + 1]) / len(actual[max(0, i - 6): i + 1]) for i in range(len(actual))]
        raw = [sc.normal_stock_days(c, d) / max(smooth[i], 3.0) for i, d in enumerate(sc.days)]
        baseline = sorted(raw[i] for i in pre_shock)[len(pre_shock) // 2] if pre_shock else 1.0
        noise = {div: 0.0 for div in C.DIVISION_PRICE}
        for i, d in enumerate(sc.days):
            scarcity = (raw[i] / baseline) ** p["price_elasticity"]
            event = 1.0
            if c == C.SHOCK["commodity"]:
                if d >= sc.shock_day:
                    k = (d - sc.shock_day).days
                    event += C.SHOCK["fear_premium"] * ramp(k + 1, 2) * math.exp(-k / C.SHOCK["fear_decay_days"])
                if d >= sc.warning_day:
                    event += 0.04
            if c == "sugar" and d >= sc.duty_day:
                event *= 1 + 0.06 * ramp((d - sc.duty_day).days + 1, 5)
            for div, level in C.DIVISION_PRICE.items():
                noise[div] = 0.7 * noise[div] + rng.gauss(0, 0.012)
                wholesale = p["base_wholesale"] * seasonal(C.SEASONAL_PRICE[c], d) * scarcity * event * level * (1 + noise[div])
                markup = p["retail_markup"] + (0.05 if c == C.SHOCK["commodity"] and d >= sc.shock_day else 0)
                retail = wholesale * markup * (1 + rng.gauss(0, 0.008))
                rows.append(dict(observed_on=d, wholesale_price=round(wholesale), retail_price=round(retail),
                                 source=C.PRICE_SOURCE, commodity_id=c, division_id=div))
                retail_lookup[(c, div, d)] = retail
    return rows, retail_lookup


def make_reports(rng: random.Random, sc: Scenario, retail: dict) -> list[dict]:
    rows = []
    for c in C.COMMODITIES:
        for d in sc.days:
            shocked = c == C.SHOCK["commodity"] and d >= sc.shock_day
            for div, wt in C.DIVISION_WEIGHT.items():
                lam = C.REPORTS_PER_DAY * wt * (C.SHOCK_REPORT_MULTIPLIER if shocked else 1)
                for _ in range(poisson(rng, lam)):
                    paid = retail[(c, div, d)] * rng.lognormvariate(0.02, 0.04)
                    if rng.random() < (C.OVERCHARGE_CHANCE * (2 if shocked else 1)):
                        paid *= rng.uniform(1.08, 1.35)
                    rows.append(dict(price_paid=round(paid), commodity_id=c, division_id=div,
                                     reported_at=at(d, rng.randint(9, 21), rng.randint(0, 59))))
    rows.sort(key=lambda r: r["reported_at"])
    return rows


BACKGROUND_NEWS = [
    ("Light rain likely in parts of the country this week", None, None),
    ("Winter vegetables arrive in Dhaka kitchen markets", None, None),
    ("Bangladesh Bank keeps policy rate unchanged", None, None),
    ("Potato prices steady at Karwan Bazar", None, None),
    ("New container terminal handling begins at Chattogram port", None, None),
    ("Good onion seedling outlook reported in Faridpur and Pabna", "onion", None),
    ("Palm oil futures little changed on Malaysian exchange", "oil", "Malaysia"),
    ("Brazil sugar cane crushing ahead of last season", "sugar", "Brazil"),
    ("দেশের কয়েকটি অঞ্চলে হালকা বৃষ্টির সম্ভাবনা", None, None),
    ("রাজধানীর বাজারে শীতের সবজির সরবরাহ বেড়েছে", None, None),
    ("চট্টগ্রাম বন্দরে কনটেইনার জট কমেছে", None, None),
]


def make_news(rng: random.Random, sc: Scenario) -> list[dict]:
    rows = []

    def add(d: date, headline: str, etype: str, conf: float, c: str | None, country: str | None) -> None:
        if not (sc.start <= d <= sc.end):
            return
        pub = at(d, rng.randint(7, 22), rng.randint(0, 59))
        rows.append(dict(headline=headline, source_name="synthetic", url=None, published_at=pub,
                         detected_at=pub + timedelta(minutes=rng.randint(5, 40)), country=country,
                         event_type=etype, confidence=round(conf, 3), commodity_id=c))

    for d in sc.days:
        if rng.random() < 0.25:
            h, c, country = rng.choice(BACKGROUND_NEWS)
            add(d, h, "none", rng.uniform(0.80, 0.97), c, country)

    s = sc.shock_day
    add(sc.end - timedelta(100), "Indonesia considers tighter palm oil export quota", "export_restriction", 0.72, "oil", "Indonesia")
    add(sc.warning_day, "India raises minimum export price on onion", "export_restriction", 0.84, "onion", "India")
    add(sc.duty_day, "Regulatory duty on raw sugar imports raised", "duty_hike", 0.88, "sugar", "Bangladesh")
    add(s, "India bans onion exports with immediate effect", "export_ban", 0.96, "onion", "India")
    add(s, "ভারত পেঁয়াজ রপ্তানি নিষিদ্ধ করেছে", "export_ban", 0.93, "onion", "India")
    add(s + timedelta(2), "Onion trucks stuck at land ports after export halt", "none", 0.74, "onion", "India")
    rows.sort(key=lambda r: r["published_at"])
    return rows


# ---------------------------------------------------------------------------
# Build everything (pure: no database, so tests can call it)
# ---------------------------------------------------------------------------
def build(days: int = C.DEFAULT_DAYS, end: date | None = None, seed: int = C.RANDOM_SEED) -> dict:
    end = end or (datetime.now(TZ).date() - timedelta(1))
    sc = Scenario(end - timedelta(days - 1), end)
    rng = random.Random(seed)
    holders = make_holders(rng, sc)
    assign_weights(holders)
    hoarders = pick_hoarders(rng, holders, sc)
    shipments = make_shipments(rng, sc, holders)
    movements, national = make_movements(rng, sc, holders, hoarders, shipments)
    prices, retail = make_prices(rng, sc, national)
    labels = [dict(licence_no=holders[x["holder_key"]]["licence_no"], holder_name=holders[x["holder_key"]]["name"],
                   commodity_id=x["commodity"], pattern=x["pattern"],
                   is_hoarding=int(x["pattern"] != "legit_pause"),
                   window_start=x["window_start"], window_end=sc.end) for x in hoarders]
    return dict(scenario=sc, holders=holders, movements=movements, shipments=shipments, prices=prices,
                reports=make_reports(rng, sc, retail), news=make_news(rng, sc), national=national,
                labels=labels)


# ---------------------------------------------------------------------------
# Output
# ---------------------------------------------------------------------------
HOLDER_COLS = ["name", "licence_no", "holder_type", "address_line", "district_id", "phone", "is_verified",
               "created_at", "capacity_t", "bin_no", "market_name", "shop_size"]
MOVE_COLS = ["lot_code", "direction", "qty_t", "party_name", "note", "created_at", "holder_id", "commodity_id"]
SHIP_COLS = ["lc_no", "qty_t", "origin_country", "lc_opened_on", "expected_arrival", "status", "importer_id", "commodity_id"]
PRICE_COLS = ["observed_on", "wholesale_price", "retail_price", "source", "commodity_id", "division_id"]
REPORT_COLS = ["price_paid", "reported_at", "commodity_id", "division_id"]
NEWS_COLS = ["headline", "source_name", "url", "published_at", "detected_at", "country", "event_type",
             "confidence", "commodity_id"]


def _with_ids(data: dict, ids: dict[int, int]) -> dict[str, list[tuple]]:
    """Table rows as tuples, with local holder keys replaced by database ids."""
    return {
        "stock_movements": [tuple(ids[r["holder_key"]] if k == "holder_id" else r[k] for k in MOVE_COLS)
                            for r in data["movements"]],
        "import_shipments": [tuple(ids[r["importer_key"]] if k == "importer_id" else r[k] for k in SHIP_COLS)
                             for r in data["shipments"]],
        "price_observations": [tuple(r[k] for k in PRICE_COLS) for r in data["prices"]],
        "citizen_reports": [tuple(r[k] for k in REPORT_COLS) for r in data["reports"]],
        "news_events": [tuple(r[k] for k in NEWS_COLS) for r in data["news"]],
    }


COLS = {"stock_movements": MOVE_COLS, "import_shipments": SHIP_COLS, "price_observations": PRICE_COLS,
        "citizen_reports": REPORT_COLS, "news_events": NEWS_COLS}


def write_labels(data: dict) -> Path:
    OUTPUT_DIR.mkdir(exist_ok=True)
    path = OUTPUT_DIR / "hoarding_labels.csv"
    with path.open("w", newline="", encoding="utf-8") as f:
        wr = csv.DictWriter(f, fieldnames=list(data["labels"][0]))
        wr.writeheader()
        wr.writerows(data["labels"])
    return path


def write_csv(data: dict) -> None:
    OUTPUT_DIR.mkdir(exist_ok=True)
    ids = {h["key"]: h["key"] + 1 for h in data["holders"]}  # ids as they would be in a fresh database
    with (OUTPUT_DIR / "holders.csv").open("w", newline="", encoding="utf-8") as f:
        wr = csv.writer(f)
        wr.writerow(["holder_id"] + HOLDER_COLS)
        wr.writerows([[ids[h["key"]]] + [h[k] for k in HOLDER_COLS] for h in data["holders"]])
    for table, rows in _with_ids(data, ids).items():
        with (OUTPUT_DIR / f"{table}.csv").open("w", newline="", encoding="utf-8") as f:
            wr = csv.writer(f)
            wr.writerow(COLS[table])
            wr.writerows(rows)
    print(f"CSV files written to {OUTPUT_DIR}")


GENERATED_TABLES = ["alert_reasons", "alerts", "forecast_points", "forecasts", "news_events", "citizen_reports",
                    "price_observations", "import_shipments", "stock_movements", "users", "holders"]


def write_db(data: dict, url: str, reset: bool) -> None:
    try:
        import psycopg
    except ImportError:
        sys.exit("psycopg is not installed. Run:  pip install -r requirements.txt")

    with psycopg.connect(url) as conn, conn.cursor() as cur:
        cur.execute("SELECT (SELECT count(*) FROM divisions), (SELECT count(*) FROM commodities), "
                    "(SELECT count(*) FROM holders)")
        n_div, n_com, n_hold = cur.fetchone()
        if n_div != 8 or n_com != 3:
            sys.exit("Reference data missing. Run database/run_all.sql first.")
        if n_hold and not reset:
            sys.exit(f"The database already has {n_hold} holders. Re-run with --reset to wipe generated data "
                     "(this also deletes users, so run the backend's seed-users script again afterwards).")
        if reset:
            cur.execute(f"TRUNCATE {', '.join(GENERATED_TABLES)} RESTART IDENTITY CASCADE")
            print("Old generated data removed (users too: re-run the backend seed-users script).")

        ids = {}
        for h in data["holders"]:
            cur.execute(f"INSERT INTO holders ({', '.join(HOLDER_COLS)}) VALUES ({', '.join(['%s'] * len(HOLDER_COLS))}) "
                        "RETURNING holder_id", [h[k] for k in HOLDER_COLS])
            ids[h["key"]] = cur.fetchone()[0]

        for table, rows in _with_ids(data, ids).items():
            print(f"  writing {len(rows):>6} rows to {table} ...", flush=True)
            # The ledger's stock-out trigger looks up each holder's stock on every insert.
            # Loading in chunks and refreshing table statistics keeps those lookups on the index
            # (on an empty table PostgreSQL would otherwise scan the whole table each time).
            for i in range(0, len(rows), 5000):
                with cur.copy(f"COPY {table} ({', '.join(COLS[table])}) FROM STDIN") as cp:
                    for r in rows[i:i + 5000]:
                        cp.write_row(r)
                cur.execute(f"ANALYZE {table}")

        cur.execute("SELECT commodity_id, stock_t, pipeline_t, days_of_supply FROM v_national_supply ORDER BY 1")
        print("\nNational supply now (v_national_supply):")
        print(f"  {'commodity':<10}{'stock t':>12}{'pipeline t':>14}{'days':>8}")
        for c, s, p, dos in cur.fetchall():
            print(f"  {c:<10}{float(s):>12,.0f}{float(p):>14,.0f}{float(dos):>8.1f}")


def load_env() -> None:
    """Reads ai-service/.env (KEY=value lines) without needing python-dotenv."""
    env = Path(__file__).resolve().parent.parent / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())


def main() -> None:
    ap = argparse.ArgumentParser(description="Generate BazaarPulse synthetic data.")
    ap.add_argument("--days", type=int, default=C.DEFAULT_DAYS, help="days of history (default 180)")
    ap.add_argument("--end-date", type=date.fromisoformat, help="last day of data, YYYY-MM-DD (default: yesterday)")
    ap.add_argument("--seed", type=int, default=C.RANDOM_SEED, help="random seed (default 2026)")
    ap.add_argument("--csv", action="store_true", help="only write CSV files to data_gen/output/, no database")
    ap.add_argument("--reset", action="store_true", help="wipe earlier generated data before writing")
    args = ap.parse_args()
    if args.days < 60:
        sys.exit("--days must be at least 60 (the shock scenario needs the room).")

    data = build(args.days, args.end_date, args.seed)
    sc = data["scenario"]
    print(f"BazaarPulse synthetic data: {sc.start} to {sc.end} (seed {args.seed})")
    print(f"  {len(data['holders'])} holders, {len(data['movements'])} movements, {len(data['shipments'])} shipments, "
          f"{len(data['prices'])} prices, {len(data['reports'])} citizen reports, {len(data['news'])} news events")
    print(f"  shock: {C.SHOCK['country']} {C.SHOCK['commodity']} export ban on {sc.shock_day}")
    print(f"  hoarding answer key: {write_labels(data)}")

    if args.csv:
        write_csv(data)
    else:
        load_env()
        write_db(data, os.environ.get("DATABASE_URL", DEFAULT_DB_URL), args.reset)
    print("Done.")


if __name__ == "__main__":
    main()
