-- =====================================================================
-- BazaarPulse database · 04_market.sql               Owner: Person C
-- Market prices and citizen overcharging reports.
-- =====================================================================

-- PRICE_OBSERVATION (strong entity)
--   COMMODITY priced_as PRICE_OBSERVATION (1:N, Step 4)
--   DIVISION  observed_in PRICE_OBSERVATION (1:N, Step 4)
CREATE TABLE price_observations (
    price_id         BIGINT        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    observed_on      DATE          NOT NULL,
    wholesale_price  NUMERIC(8,2)  CHECK (wholesale_price > 0),
    retail_price     NUMERIC(8,2)  CHECK (retail_price > 0),
    source           VARCHAR(60)   NOT NULL DEFAULT 'sample',    -- e.g. 'TCB', 'trader report', 'sample'
    commodity_id     VARCHAR(20)   NOT NULL
                     REFERENCES commodities(commodity_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    division_id      SMALLINT      NOT NULL
                     REFERENCES divisions(division_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CHECK (wholesale_price IS NOT NULL OR retail_price IS NOT NULL),
    UNIQUE (commodity_id, division_id, observed_on, source)
);
CREATE INDEX idx_prices_commodity_date ON price_observations (commodity_id, observed_on);

-- CITIZEN_REPORT (strong entity) — anonymous "I paid too much" reports
--   COMMODITY about CITIZEN_REPORT (1:N, Step 4)
--   DIVISION  from  CITIZEN_REPORT (1:N, Step 4)
-- "over_by" (price_paid − fair_price_max) is derived, so it is not stored.
CREATE TABLE citizen_reports (
    report_id      BIGINT        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    price_paid     NUMERIC(8,2)  NOT NULL CHECK (price_paid > 0),
    reported_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
    commodity_id   VARCHAR(20)   NOT NULL
                   REFERENCES commodities(commodity_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    division_id    SMALLINT      NOT NULL
                   REFERENCES divisions(division_id) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- Reports with the derived over_by value
CREATE VIEW v_citizen_reports AS
SELECT  r.*,
        GREATEST(r.price_paid - c.fair_price_max, 0) AS over_by
FROM    citizen_reports r
JOIN    commodities c ON c.commodity_id = r.commodity_id;
