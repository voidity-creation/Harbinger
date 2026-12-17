-- Runs every schema file and the reference seed in the right order.
-- Usage (from the repo root):
--   psql "postgresql://bazaarpulse:bazaarpulse_dev@localhost:5432/bazaarpulse" -f database/run_all.sql
\set ON_ERROR_STOP on
\ir schema/01_reference.sql
\ir schema/02_actors.sql
\ir schema/03_ledger.sql
\ir schema/04_market.sql
\ir schema/05_intelligence.sql
\ir schema/06_bangla_alerts.sql
\ir seed/01_reference_data.sql
