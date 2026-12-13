"""
BazaarPulse synthetic data generator: settings.

Every number the generator uses lives here, so the team can see (and the
judges can ask about) exactly what the fake data is calibrated to.

IMPORTANT: these are planning estimates for a demo, not official statistics.
Daily demand and fair-price bands come from the `commodities` table seed
(database/seed/01_reference_data.sql), which matches the Round 1 prototype.
"""

# ---------------------------------------------------------------------------
# Run settings
# ---------------------------------------------------------------------------
RANDOM_SEED = 2026          # same seed -> exactly the same data every run
DEFAULT_DAYS = 180          # about 6 months of history
UTC_OFFSET_HOURS = 6        # Bangladesh time (no daylight saving)
PRICE_SOURCE = "synthetic"  # value written to price_observations.source

# ---------------------------------------------------------------------------
# Commodities (must match the commodities table)
# ---------------------------------------------------------------------------
# daily_demand_t   : national consumption per day, tonnes (from the seed file)
# import_share     : part of supply that is imported (onion ~25%, oil ~90%, sugar ~95%)
# importer_dwell   : average days imported stock stays with the importer
# base_wholesale   : normal wholesale price, Tk per kg or litre
# retail_markup    : retail price = wholesale x this
# price_elasticity : how strongly price reacts when stock runs short
COMMODITIES = {
    "onion": dict(daily_demand_t=9860, import_share=0.25, importer_dwell=8,
                  base_wholesale=50, retail_markup=1.14, price_elasticity=0.65),
    "oil":   dict(daily_demand_t=6300, import_share=0.90, importer_dwell=12,
                  base_wholesale=172, retail_markup=1.09, price_elasticity=0.30),
    "sugar": dict(daily_demand_t=5480, import_share=0.95, importer_dwell=12,
                  base_wholesale=110, retail_markup=1.09, price_elasticity=0.30),
}

# National stock, in DAYS OF DEMAND, on the 15th of each month (Jan..Dec).
# Onion: harvest in Mar-Apr fills stores, they drain until the Oct-Nov lean
# season, early crop arrives in Dec. Oil and sugar are import-fed, so flatter
# (a small build-up before Ramadan in Jan-Feb).
SEASONAL_STOCK_DAYS = {
    "onion": [32, 30, 50, 80, 78, 68, 58, 48, 38, 30, 25, 28],
    "oil":   [34, 36, 32, 30, 30, 30, 30, 30, 31, 31, 32, 33],
    "sugar": [46, 48, 42, 40, 40, 40, 41, 41, 42, 42, 43, 45],
}

# Normal price level by month (1.0 = base). Onion is dearest in the lean season.
SEASONAL_PRICE = {
    "onion": [1.05, 1.00, 0.90, 0.82, 0.85, 0.92, 0.96, 1.00, 1.06, 1.12, 1.18, 1.10],
    "oil":   [1.02, 1.03, 1.02, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.01, 1.01],
    "sugar": [1.03, 1.05, 1.03, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.01, 1.02],
}

# Where imports come from, shipment size (t) and lead time (days from LC to arrival)
IMPORT_ROUTES = {
    "onion": [  # mostly by truck over land ports, small lots, short lead time
        dict(country="India",    weight=0.80, lot_t=(150, 600),     lead=(6, 14)),
        dict(country="China",    weight=0.12, lot_t=(800, 2500),    lead=(30, 45)),
        dict(country="Pakistan", weight=0.08, lot_t=(800, 2500),    lead=(25, 40)),
    ],
    "oil": [    # bulk vessels into Chattogram
        dict(country="Indonesia", weight=0.45, lot_t=(8000, 22000), lead=(30, 50)),
        dict(country="Malaysia",  weight=0.30, lot_t=(8000, 22000), lead=(30, 50)),
        dict(country="Brazil",    weight=0.15, lot_t=(15000, 30000), lead=(45, 65)),
        dict(country="Argentina", weight=0.10, lot_t=(15000, 30000), lead=(45, 65)),
    ],
    "sugar": [
        dict(country="Brazil",   weight=0.65, lot_t=(15000, 35000), lead=(45, 65)),
        dict(country="India",    weight=0.20, lot_t=(3000, 9000),   lead=(15, 30)),
        dict(country="Thailand", weight=0.15, lot_t=(8000, 20000),  lead=(30, 45)),
    ],
}
CANCEL_RATE = 0.03          # share of letters of credit that get cancelled anyway

# ---------------------------------------------------------------------------
# Stock holders (businesses)
# ---------------------------------------------------------------------------
# Number of non-importer holders per division (bigger markets get more)
HOLDERS_PER_DIVISION = {1: 40, 2: 30, 3: 22, 4: 20, 5: 10, 6: 12, 7: 18, 8: 12}
TYPE_MIX = {"cold_storage": 0.20, "wholesaler": 0.45, "retailer": 0.35}

# Share of the non-imported national stock held by each holder type
TYPE_SHARE = {
    "onion": {"cold_storage": 0.48, "wholesaler": 0.515, "retailer": 0.005},
    "oil":   {"wholesaler": 0.99, "retailer": 0.01},
    "sugar": {"wholesaler": 0.99, "retailer": 0.01},
}
# Chance that a holder records at least one movement on a given day
ACTIVITY = {"cold_storage": 0.55, "wholesaler": 0.80, "retailer": 0.65, "importer": 0.75}

# Importers: (district_id, commodities) -- land ports for onion, sea port / Dhaka for oil and sugar
IMPORTERS = [
    (36, ["onion"]),            # Jashore (Benapole)
    (35, ["onion"]),            # Satkhira (Bhomra)
    (28, ["onion"]),            # Chapai Nawabganj (Sona Masjid)
    (54, ["onion"]),            # Dinajpur (Hili)
    (14, ["onion", "sugar"]),   # Chattogram
    (14, ["oil"]), (14, ["oil"]), (14, ["oil", "sugar"]), (14, ["sugar"]),
    (3,  ["oil"]), (3,  ["sugar"]),                       # Narayanganj
    (1,  ["oil", "sugar"]), (1, ["onion", "oil"]),        # Dhaka
]

# Relative market size per division (used for prices and citizen reports)
DIVISION_WEIGHT = {1: 3.0, 2: 2.0, 3: 1.2, 4: 1.1, 5: 0.6, 6: 0.8, 7: 1.0, 8: 0.7}
# Division price level (Dhaka and Sylhet a bit dearer, producing regions cheaper)
DIVISION_PRICE = {1: 1.03, 2: 1.02, 3: 0.97, 4: 0.99, 5: 1.00, 6: 1.04, 7: 0.97, 8: 0.99}

# Fixed demo holder so Person A's seed-users script can link the demo trader to it
# (look it up by licence_no, because holder_id is auto-generated).
DEMO_HOLDER = dict(name="Shapla Cold Storage", licence_no="CS-0457",
                   holder_type="cold_storage", district_id=6, capacity_t=None,  # capacity is sized automatically
                   commodities=["onion"])

# Invented business names. Big real company names are avoided on purpose.
NAME_PARTS = ["Padma", "Jamuna", "Rupsha", "Surma", "Teesta", "Karatoya", "Dhanshiri",
              "Kopotakkho", "Bismillah", "Madina", "Bhai Bhai", "Ma Babar Doa", "Sonali",
              "Rupali", "Nur", "Haque", "Rahman", "Hossain", "Alif", "Barakah", "Janata",
              "Momin", "Notun", "Sabuj", "Aronno", "Dishari", "Prottasha", "Shimanto",
              "Mitali", "Shotota", "Ananda", "Kushum", "Bonolota", "Nirob", "Ujala"]
NAME_SUFFIX = {
    "cold_storage": ["Cold Storage", "Hima Ghar", "Cold Storage Ltd"],
    "importer":     ["Import House", "Agro Imports", "Commodities Ltd", "Import & Export"],
    "wholesaler":   ["Arat", "Bhandar", "Traders", "Wholesale"],
    "retailer":     ["Store", "General Store", "Mudi Dokan", "Super Shop"],
}
WHOLESALE_MARKETS = {1: ["Karwan Bazar", "Shyambazar", "Moulvibazar", "Babubazar"],
                     14: ["Khatunganj", "Chaktai", "Reazuddin Bazar"]}

# ---------------------------------------------------------------------------
# The shock scenario (what the demo is about)
# ---------------------------------------------------------------------------
SHOCK = dict(
    commodity="onion",
    country="India",
    days_before_end=18,       # export ban announced 18 days before the last day
    stock_drawdown=0.30,      # panic buying drains visible stock by up to 30%
    drawdown_ramp_days=10,
    fear_premium=0.35,        # extra price jump right after the news
    fear_decay_days=25,
    early_warning_days=40,    # a minimum-export-price headline 40 days before the ban
    import_recovery=0.45,     # after the ban, other countries replace only 45% of the import need
)

# Planted hoarding cases (ground truth for the hoarding detector).
# pattern "stop_outflow": keeps buying, sells nothing (classic hoarding).
# pattern "trickle":      sells only `out_factor` of normal (harder to catch).
# pattern "legit_pause":  nothing in, nothing out (e.g. repairs) -> NOT hoarding.
HOARDERS = [
    dict(holder_type="cold_storage", commodity="onion", division_id=1, pattern="stop_outflow",
         start_days_before_end=24, buy_factor=2.6, out_factor=0.0),
    dict(holder_type="cold_storage", commodity="onion", division_id=3, pattern="stop_outflow",
         start_days_before_end=22, buy_factor=2.2, out_factor=0.0),
    dict(holder_type="wholesaler", commodity="onion", division_id=2, pattern="trickle",
         start_days_before_end=20, buy_factor=1.8, out_factor=0.12),
    dict(holder_type="wholesaler", commodity="sugar", division_id=1, pattern="trickle",
         start_days_before_end=35, buy_factor=1.6, out_factor=0.15),
    dict(holder_type="wholesaler", commodity="oil", division_id=4, pattern="legit_pause",
         start_days_before_end=14, buy_factor=0.0, out_factor=0.0),
]

# ---------------------------------------------------------------------------
# Citizen "I paid too much" reports
# ---------------------------------------------------------------------------
REPORTS_PER_DAY = 0.25        # per commodity per division (x division weight)
SHOCK_REPORT_MULTIPLIER = 4   # more reports on the shocked commodity after the news
OVERCHARGE_CHANCE = 0.18
