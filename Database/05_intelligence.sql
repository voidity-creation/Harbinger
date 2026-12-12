-- =====================================================================
-- BazaarPulse database · 05_intelligence.sql         Owner: Person B
-- Tables that store AI output: news events (shock radar), forecasts
-- (weak entity FORECAST_POINT) and alerts (with multivalued reasons).
-- =====================================================================

-- NEWS_EVENT (strong entity) — headlines classified by the shock radar
--   about COMMODITY (N:1, optional: a headline may match no commodity)
CREATE TABLE news_events (
    event_id        BIGINT        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    headline        VARCHAR(400)  NOT NULL,
    source_name     VARCHAR(80),
    url             VARCHAR(400),
    published_at    TIMESTAMPTZ,
    detected_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    country         VARCHAR(60),
    event_type      VARCHAR(20)   NOT NULL
                    CHECK (event_type IN ('export_ban', 'export_restriction', 'duty_hike', 'none')),
    confidence      NUMERIC(4,3)  CHECK (confidence BETWEEN 0 AND 1),
    commodity_id    VARCHAR(20)   REFERENCES commodities(commodity_id) ON UPDATE CASCADE ON DELETE SET NULL
);

-- FORECAST (strong entity) — one run of the supply-gap model
--   for COMMODITY (N:1, total);  for DIVISION (N:1, optional: NULL = national)
CREATE TABLE forecasts (
    forecast_id     BIGINT        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    horizon_days    SMALLINT      NOT NULL CHECK (horizon_days BETWEEN 1 AND 180),
    gap_date        DATE,                                         -- first day supply falls below threshold
    mape            NUMERIC(5,4)  CHECK (mape >= 0),              -- model error on test data
    model_version   VARCHAR(30)   NOT NULL,
    scenario        VARCHAR(20)   NOT NULL DEFAULT 'normal' CHECK (scenario IN ('normal', 'shock')),
    commodity_id    VARCHAR(20)   NOT NULL
                    REFERENCES commodities(commodity_id) ON UPDATE CASCADE ON DELETE CASCADE,
    division_id     SMALLINT      REFERENCES divisions(division_id) ON UPDATE CASCADE ON DELETE CASCADE
);

-- FORECAST_POINT (weak entity, Step 2) — owner FORECAST, partial key target_date
-- PK = owner PK + partial key
CREATE TABLE forecast_points (
    forecast_id      BIGINT        NOT NULL
                     REFERENCES forecasts(forecast_id) ON UPDATE CASCADE ON DELETE CASCADE,
    target_date      DATE          NOT NULL,
    days_of_supply   NUMERIC(7,2)  NOT NULL,
    lower_bound      NUMERIC(7,2),
    upper_bound      NUMERIC(7,2),
    PRIMARY KEY (forecast_id, target_date)
);

-- ALERT (strong entity)
--   about COMMODITY (N:1, total)        concerns HOLDER (N:1, optional)
--   in DIVISION (N:1, optional)         triggered_by NEWS_EVENT (N:1, optional)
--   actioned_by USER (N:1, optional)
CREATE TABLE alerts (
    alert_id        BIGINT        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    alert_type      VARCHAR(12)   NOT NULL CHECK (alert_type IN ('hoarding', 'release', 'import', 'shortage')),
    level           VARCHAR(5)    NOT NULL CHECK (level IN ('red', 'amber')),
    title           VARCHAR(160)  NOT NULL,
    body            TEXT          NOT NULL,
    confidence      NUMERIC(4,3)  CHECK (confidence BETWEEN 0 AND 1),
    status          VARCHAR(10)   NOT NULL DEFAULT 'open'
                    CHECK (status IN ('open', 'actioned', 'dismissed')),
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    action          VARCHAR(20)   CHECK (action IN ('send_dncrp', 'approve_release', 'notify_ministry', 'dismiss')),
    actioned_at     TIMESTAMPTZ,
    commodity_id    VARCHAR(20)   NOT NULL
                    REFERENCES commodities(commodity_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    holder_id       BIGINT        REFERENCES holders(holder_id)  ON UPDATE CASCADE ON DELETE SET NULL,
    division_id     SMALLINT      REFERENCES divisions(division_id) ON UPDATE CASCADE ON DELETE SET NULL,
    news_event_id   BIGINT        REFERENCES news_events(event_id) ON UPDATE CASCADE ON DELETE SET NULL,
    actioned_by     BIGINT        REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE SET NULL,
    CHECK ((status = 'open') = (actioned_at IS NULL))
);
CREATE INDEX idx_alerts_status ON alerts (status, created_at DESC);

-- ALERT.reasons (multivalued attribute, Step 6) — e.g. "no outflow for 21 days"
-- PK = owner FK + value
CREATE TABLE alert_reasons (
    alert_id   BIGINT        NOT NULL
               REFERENCES alerts(alert_id) ON UPDATE CASCADE ON DELETE CASCADE,
    reason     VARCHAR(200)  NOT NULL,
    PRIMARY KEY (alert_id, reason)
);
