-- =====================================================================
-- BazaarPulse database · 01_reference.sql            Owner: Person A
-- Reference data tables: divisions, districts, commodities and
-- commodity import sources (multivalued attribute, Step 6).
-- Run order: 01 → 02 → 03 → 04 → 05 (see database/README.md)
-- =====================================================================

-- DIVISION (strong entity, Step 1)
CREATE TABLE divisions (
    division_id   SMALLINT     PRIMARY KEY,
    name_en       VARCHAR(40)  NOT NULL UNIQUE,
    name_bn       VARCHAR(40)  NOT NULL
);

-- DISTRICT (strong entity, Step 1) — located_in DIVISION (1:N, Step 4)
CREATE TABLE districts (
    district_id   SMALLINT     PRIMARY KEY,
    name_en       VARCHAR(40)  NOT NULL UNIQUE,
    division_id   SMALLINT     NOT NULL
                  REFERENCES divisions(division_id) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- COMMODITY (strong entity, Step 1)
-- commodity_id is a short code such as 'onion', 'oil', 'sugar'.
CREATE TABLE commodities (
    commodity_id     VARCHAR(20)   PRIMARY KEY,
    name_en          VARCHAR(40)   NOT NULL UNIQUE,
    name_bn          VARCHAR(40)   NOT NULL,
    stock_unit       VARCHAR(10)   NOT NULL DEFAULT 't',          -- stock is kept in tonnes
    price_unit       VARCHAR(10)   NOT NULL CHECK (price_unit IN ('kg', 'litre')),
    daily_demand_t   NUMERIC(10,2) NOT NULL CHECK (daily_demand_t > 0),
    shelf_life_days  INTEGER       CHECK (shelf_life_days > 0),
    fair_price_min   NUMERIC(8,2)  NOT NULL CHECK (fair_price_min > 0),
    fair_price_max   NUMERIC(8,2)  NOT NULL,
    CHECK (fair_price_max >= fair_price_min)
);

-- COMMODITY.import_sources (multivalued attribute, Step 6)
-- PK = owner FK + value
CREATE TABLE commodity_import_sources (
    commodity_id   VARCHAR(20)  NOT NULL
                   REFERENCES commodities(commodity_id) ON UPDATE CASCADE ON DELETE CASCADE,
    country        VARCHAR(60)  NOT NULL,
    PRIMARY KEY (commodity_id, country)
);
