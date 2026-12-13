# BazaarPulse database (PostgreSQL 16 · SQL)

```
database/
├── schema/
│   ├── 01_reference.sql      divisions, districts, commodities, commodity_import_sources   (Person A)
│   ├── 02_actors.sql         holders, users                                                 (Person A)
│   ├── 03_ledger.sql         stock_movements (+ triggers), import_shipments, stock views    (Person C)
│   ├── 04_market.sql         price_observations, citizen_reports (+ view)                   (Person C)
│   └── 05_intelligence.sql   news_events, forecasts, forecast_points, alerts, alert_reasons (Person B)
├── seed/
│   └── 01_reference_data.sql 8 divisions, 64 districts, 3 commodities, import sources       (Person B)
├── diagrams/                 eer_diagram.png/.svg, schema_diagram.png/.svg                  (Person C)
├── run_all.sql               runs everything in the right order                             (Person A)
├── reset.sql                 DEV ONLY: wipes all tables so you can run again                (Person A)
└── README.md                 this file                                                      (Person A)
```

## Who pushes what

Each person copies **only their files** into the repo, then:

```bash
git pull
git add database/<your files>
git commit -m "db: <what you added>"
git push
```

| Person | Files | Suggested commit message |
|---|---|---|
| A | `schema/01_reference.sql`, `schema/02_actors.sql`, `run_all.sql`, `reset.sql`, `README.md` | `db: reference and actor tables, run scripts` |
| B | `schema/05_intelligence.sql`, `seed/01_reference_data.sql` | `db: AI output tables and reference seed data` |
| C | `schema/03_ledger.sql`, `schema/04_market.sql`, `diagrams/*` | `db: stock ledger, market tables, EER and schema diagrams` |

The files never overlap, so there are no merge conflicts. The order of pushing does not matter, but the
**run order** does (01 → 05, then seed), because later tables reference earlier ones. `run_all.sql` handles that.

## Run it locally

1. Start PostgreSQL (from the repo root): `docker compose up -d`
   (or use a PostgreSQL 16 you installed yourself; then change the connection string below).
2. Create everything:
   ```bash
   psql "postgresql://bazaarpulse:bazaarpulse_dev@localhost:5432/bazaarpulse" -f database/run_all.sql
   ```
   No `psql` on your computer? Run it inside the container instead:
   ```bash
   docker exec -i bazaarpulse-db psql -U bazaarpulse -d bazaarpulse < database/schema/01_reference.sql
   ```
   (repeat for 02, 03, 04, 05 and the seed file, in that order), or open each file in **pgAdmin / DBeaver** and run it.
3. Check it worked:
   ```sql
   SELECT * FROM v_national_supply;           -- 3 rows: onion, oil, sugar
   SELECT COUNT(*) FROM districts;            -- 64
   ```
4. Start again from scratch: run `reset.sql`, then `run_all.sql`.

## Design notes (EER → schema mapping, CSE370 steps)

| EER element | Mapping | Table / column |
|---|---|---|
| Strong entities | Step 1 | divisions, districts, commodities, holders, users, stock_movements, import_shipments, price_observations, citizen_reports, news_events, forecasts, alerts |
| FORECAST_POINT (weak, owner FORECAST, partial key target_date) | Step 2 | forecast_points, PK = (forecast_id, target_date) |
| All 1:N relationships (located_in, situated_in, records, of, enters, imports, shipped, priced_as, observed_in, about, from, mentions, predicts, covers, warns_on, concerns, raised_in, triggered_by, actions, works_for, assigned_to) | Step 4 | FK on the N side, not underlined |
| COMMODITY.import_sources, ALERT.reasons (multivalued) | Step 6 | commodity_import_sources, alert_reasons, PK = owner FK + value |
| HOLDER d,total → COLD_STORAGE / IMPORTER / WHOLESALER / RETAILER | **Step 8C** (allowed because the specialization is disjoint) | holders.holder_type + subclass columns capacity_t, bin_no, market_name, shop_size; CHECKs keep each subclass column NULL for other types |
| USER d,total → REGULATOR / TRADER / ADMIN | **Step 8C** (disjoint) | users.user_type + agency, designation, division_id (regulator), holder_id (trader) |
| Derived attributes: HOLDER.current_stock, COMMODITY.days_of_supply, CITIZEN_REPORT.over_by | Not stored | views v_holder_stock, v_division_stock, v_national_supply, v_citizen_reports |

Why 8C: a single table keeps the backend queries simple (no joins to sub-tables) and is legal because both
specializations are disjoint. CHECK constraints stop a retailer from having a `capacity_t`, a trader from
having no holder, and so on.

## Rules the database enforces itself

- **Append-only ledger:** `UPDATE` or `DELETE` on `stock_movements` is blocked by a trigger. Mistakes are fixed with a new correcting movement, which keeps a full audit trail.
- **No negative stock:** a stock-out bigger than the holder's current stock is rejected.
- **Valid values:** CHECK constraints on directions, statuses, alert levels, prices > 0, confidence between 0 and 1, etc.
- **Referential integrity:** every FK has an explicit `ON DELETE` rule (RESTRICT for core data, CASCADE for owned rows such as forecast points and alert reasons).

## Schema in text form (PK in **bold**, FKs listed below each)

- divisions(**division_id**, name_en, name_bn)
- districts(**district_id**, name_en, division_id) · division_id → divisions
- commodities(**commodity_id**, name_en, name_bn, stock_unit, price_unit, daily_demand_t, shelf_life_days, fair_price_min, fair_price_max)
- commodity_import_sources(**commodity_id, country**) · commodity_id → commodities
- holders(**holder_id**, name, licence_no, holder_type, address_line, district_id, phone, is_verified, created_at, capacity_t, bin_no, market_name, shop_size) · district_id → districts
- users(**user_id**, full_name, email, password_hash, phone, user_type, created_at, agency, designation, division_id, holder_id) · division_id → divisions · holder_id → holders
- stock_movements(**movement_id**, lot_code, direction, qty_t, party_name, note, created_at, holder_id, commodity_id, entered_by) · holder_id → holders · commodity_id → commodities · entered_by → users
- import_shipments(**shipment_id**, lc_no, qty_t, origin_country, lc_opened_on, expected_arrival, status, importer_id, commodity_id) · importer_id → holders · commodity_id → commodities
- price_observations(**price_id**, observed_on, wholesale_price, retail_price, source, commodity_id, division_id) · commodity_id → commodities · division_id → divisions
- citizen_reports(**report_id**, price_paid, reported_at, commodity_id, division_id) · commodity_id → commodities · division_id → divisions
- news_events(**event_id**, headline, source_name, url, published_at, detected_at, country, event_type, confidence, commodity_id) · commodity_id → commodities
- forecasts(**forecast_id**, created_at, horizon_days, gap_date, mape, model_version, scenario, commodity_id, division_id) · commodity_id → commodities · division_id → divisions
- forecast_points(**forecast_id, target_date**, days_of_supply, lower_bound, upper_bound) · forecast_id → forecasts
- alerts(**alert_id**, alert_type, level, title, body, confidence, status, created_at, action, actioned_at, commodity_id, holder_id, division_id, news_event_id, actioned_by) · commodity_id → commodities · holder_id → holders · division_id → divisions · news_event_id → news_events · actioned_by → users
- alert_reasons(**alert_id, reason**) · alert_id → alerts
