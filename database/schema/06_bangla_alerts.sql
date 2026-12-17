-- =====================================================================
-- BazaarPulse database · 06_bangla_alerts.sql        (Dec 18)
-- Alerts in Bangla, next to the English text (same idea as name_en /
-- name_bn). NULL = no Bangla text stored, the app shows the English one.
-- Safe to run more than once and on a database that already has data.
-- The backend also does this by itself when it starts.
-- =====================================================================
ALTER TABLE alerts        ADD COLUMN IF NOT EXISTS title_bn  VARCHAR(200);
ALTER TABLE alerts        ADD COLUMN IF NOT EXISTS body_bn   TEXT;
ALTER TABLE alert_reasons ADD COLUMN IF NOT EXISTS reason_bn VARCHAR(600);
