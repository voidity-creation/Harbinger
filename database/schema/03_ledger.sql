-- =====================================================================
-- BazaarPulse database · 03_ledger.sql               Owner: Person C
-- The stock ledger (append-only movements) and import pipeline.
-- Current stock is a DERIVED value, so it is a VIEW, not a column.
-- =====================================================================

-- STOCK_MOVEMENT (strong entity)
--   HOLDER   records  STOCK_MOVEMENT (1:N, total on movement side, Step 4)
--   COMMODITY of      STOCK_MOVEMENT (1:N, Step 4)
--   USER     enters   STOCK_MOVEMENT (1:N, Step 4)
-- Rows are never updated or deleted: a mistake is fixed with a new
-- correcting movement (append-only audit trail).
CREATE TABLE stock_movements (
    movement_id     BIGINT        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    lot_code        VARCHAR(30)   NOT NULL,                      -- QR lot ID, e.g. LOT-2612-4821
    direction       VARCHAR(3)    NOT NULL CHECK (direction IN ('in', 'out')),
    qty_t           NUMERIC(12,2) NOT NULL CHECK (qty_t > 0),
    party_name      VARCHAR(120),                                -- supplier / buyer text
    note            VARCHAR(200),
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    holder_id       BIGINT        NOT NULL
                    REFERENCES holders(holder_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    commodity_id    VARCHAR(20)   NOT NULL
                    REFERENCES commodities(commodity_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    entered_by      BIGINT        REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE SET NULL
);
CREATE INDEX idx_movements_holder_commodity ON stock_movements (holder_id, commodity_id, created_at);
CREATE INDEX idx_movements_commodity_time   ON stock_movements (commodity_id, created_at);

-- Block UPDATE and DELETE on the ledger (append-only rule)
CREATE OR REPLACE FUNCTION forbid_ledger_change() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'stock_movements is append-only: add a correcting movement instead';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_movements_append_only
    BEFORE UPDATE OR DELETE ON stock_movements
    FOR EACH ROW EXECUTE FUNCTION forbid_ledger_change();

-- Block a stock-out larger than the holder's current stock
CREATE OR REPLACE FUNCTION check_stock_out() RETURNS trigger AS $$
DECLARE
    current_t NUMERIC;
BEGIN
    IF NEW.direction = 'out' THEN
        PERFORM pg_advisory_xact_lock(hashtextextended(concat(NEW.holder_id, ':', NEW.commodity_id), 0));
        SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN qty_t ELSE -qty_t END), 0)
          INTO current_t
          FROM stock_movements
         WHERE holder_id = NEW.holder_id AND commodity_id = NEW.commodity_id;
        IF NEW.qty_t > current_t THEN
            RAISE EXCEPTION 'Stock-out of % t exceeds current stock of % t', NEW.qty_t, current_t;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_movements_check_stock_out
    BEFORE INSERT ON stock_movements
    FOR EACH ROW EXECUTE FUNCTION check_stock_out();

-- IMPORT_SHIPMENT (strong entity) — the import pipeline
--   IMPORTER (holder) imports SHIPMENT (1:N, Step 4)
--   COMMODITY of SHIPMENT (1:N, Step 4)
CREATE TABLE import_shipments (
    shipment_id       BIGINT        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    lc_no             VARCHAR(40)   NOT NULL UNIQUE,             -- letter of credit number
    qty_t             NUMERIC(12,2) NOT NULL CHECK (qty_t > 0),
    origin_country    VARCHAR(60)   NOT NULL,
    lc_opened_on      DATE          NOT NULL,
    expected_arrival  DATE          NOT NULL,
    status            VARCHAR(12)   NOT NULL DEFAULT 'contracted'
                      CHECK (status IN ('contracted', 'in_transit', 'arrived', 'cancelled')),
    importer_id       BIGINT        NOT NULL
                      REFERENCES holders(holder_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    commodity_id      VARCHAR(20)   NOT NULL
                      REFERENCES commodities(commodity_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CHECK (expected_arrival >= lc_opened_on)
);

-- ---------- Derived views (derived attributes are not stored) ----------

-- Current stock per holder and commodity
CREATE VIEW v_holder_stock AS
SELECT  m.holder_id,
        m.commodity_id,
        SUM(CASE WHEN m.direction = 'in' THEN m.qty_t ELSE -m.qty_t END) AS stock_t,
        MAX(m.created_at) AS last_movement_at
FROM    stock_movements m
GROUP BY m.holder_id, m.commodity_id;

-- Stock per division and commodity
CREATE VIEW v_division_stock AS
SELECT  d.division_id,
        hs.commodity_id,
        SUM(hs.stock_t) AS stock_t
FROM    v_holder_stock hs
JOIN    holders   h ON h.holder_id   = hs.holder_id
JOIN    districts d ON d.district_id = h.district_id
GROUP BY d.division_id, hs.commodity_id;

-- National picture: stock + pipeline + days of supply
CREATE VIEW v_national_supply AS
SELECT  c.commodity_id,
        COALESCE(s.stock_t, 0)    AS stock_t,
        COALESCE(p.pipeline_t, 0) AS pipeline_t,
        c.daily_demand_t,
        ROUND((COALESCE(s.stock_t, 0) + COALESCE(p.pipeline_t, 0)) / c.daily_demand_t, 1) AS days_of_supply
FROM    commodities c
LEFT JOIN (SELECT commodity_id, SUM(stock_t) AS stock_t
             FROM v_holder_stock GROUP BY commodity_id) s ON s.commodity_id = c.commodity_id
LEFT JOIN (SELECT commodity_id, SUM(qty_t) AS pipeline_t
             FROM import_shipments
            WHERE status IN ('contracted', 'in_transit')
            GROUP BY commodity_id) p ON p.commodity_id = c.commodity_id;
