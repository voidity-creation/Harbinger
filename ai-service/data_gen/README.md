# Synthetic data generator (Person B)

Fills the BazaarPulse database with about **6 months of invented but realistic data**, so the
dashboard shows real numbers, the AI models have history to learn from, and the API can be tested.

> **Why synthetic?** Warehouse-level stock data is not public in Bangladesh. That gap is the
> problem BazaarPulse solves. So the data is invented, but **calibrated to national planning
> figures** (daily demand, import shares, seasons, fair-price bands). Every number is in
> `config.py`. Say this openly in the pitch. In a real rollout the data comes from traders.

## What it creates

| Table | Rows (default run) | What's in it |
|---|---|---|
| `holders` | ~178 | Cold storages, wholesalers (arats), retailers and importers in all 8 divisions. Names are invented. |
| `stock_movements` | ~81,000 | Opening balances, then daily stock in/out. Respects the append-only and no-negative-stock rules. |
| `import_shipments` | ~1,000 | Letters of credit (LCs). Arrived ones feed importers' stock; open ones count as pipeline. |
| `price_observations` | 4,320 | Daily wholesale + retail price, 3 commodities × 8 divisions × 180 days (`source = 'synthetic'`). |
| `citizen_reports` | ~1,500 | Anonymous "I paid too much" reports, rising after the shock. |
| `news_events` | ~50 | Background headlines (English + Bangla) plus the planted events below. |

It does **not** fill `users` (passwords must be hashed by the backend's `seed-users` script),
`forecasts` or `alerts` (those are what the AI models produce).

## The built-in story (what the demo shows)

1. **Normal season:** onion stock drains from the harvest peak towards the Oct–Nov lean season; oil and sugar are steady, fed by import ships.
2. **~58 days before the end:** "India raises minimum export price on onion" (early warning).
3. **~18 days before the end:** "India bans onion exports". Open Indian onion LCs are cancelled,
   other countries replace only part of the imports, visible stock falls and onion prices jump about 30%.
4. **Hoarding:** 4 holders are made to hoard on purpose (2 cold storages stop selling onion completely,
   1 onion wholesaler and 1 sugar wholesaler sell only a trickle while buying more).
   1 oil wholesaler simply goes quiet (repairs), which is **not** hoarding: a fair test for false alarms.

The answer key is written to `data_gen/output/hoarding_labels.csv` (licence number, commodity,
pattern, window, `is_hoarding`). Use it to measure the hoarding detector's precision and recall.

The demo trader's business is fixed: **Shapla Cold Storage, licence `CS-0457`** (Munshiganj). It is never a
hoarder. Person A's `seed-users` script should look it up by `licence_no` (holder IDs are auto-generated).

## How to run

From the `ai-service/` folder, with PostgreSQL running and `database/run_all.sql` already applied:

```bash
python -m venv .venv
.venv\Scripts\activate            # Windows   (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
copy .env.example .env            # Windows   (macOS/Linux: cp .env.example .env), then edit if needed

python -m data_gen.generate       # writes to the database (about 10–20 seconds)
python -m pytest tests            # 8 checks, no database needed
```

Options:

| Command | Does |
|---|---|
| `python -m data_gen.generate --reset` | Wipes earlier generated data first (also wipes `users` → run `seed-users` again) |
| `python -m data_gen.generate --csv` | Writes CSV files to `data_gen/output/` only, no database |
| `--days 120` | Shorter history (minimum 60) |
| `--end-date 2026-12-19` | Last day of data (default: yesterday) |
| `--seed 7` | Different random data (default 2026 gives the same data every time) |

**Order on a fresh database:** `database/run_all.sql` → `python -m data_gen.generate` → backend `seed-users`.

## Known simplifications (be ready if judges ask)

- Holders' stock follows the national seasonal pattern; individual trades between holders don't add up
  exactly (party names are labels, not linked records).
- Days of supply counts all open LCs as pipeline, so oil and sugar (long sea voyages) show 60–80 days in total
  while their warehouse stock alone is about 30–40 days.
- Prices respond to shortage through a simple formula in `config.py`, not a fitted economic model.
- Phone numbers are left empty on purpose, because random numbers could belong to real people.
