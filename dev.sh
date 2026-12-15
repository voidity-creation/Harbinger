#!/usr/bin/env bash
# Runs the whole BazaarPulse project with one command:   bash dev.sh
# First run: sets everything up (a few minutes). Later runs: just starts it.
# Safe to run again: it skips whatever is already done. Stop with Ctrl + C.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

URL="postgresql://bazaarpulse:bazaarpulse_dev@localhost:5432/bazaarpulse"
db() { docker exec bazaarpulse-db psql "$URL" -v ON_ERROR_STOP=1 "$@"; }
install() { # npm ci only when packages are missing or the lock file changed
  if [ ! -f "$1/node_modules/.package-lock.json" ] || [ "$1/package-lock.json" -nt "$1/node_modules/.package-lock.json" ]; then
    (cd "$1" && npm ci --no-audit --no-fund)
  fi
}

echo "[1/5] Database"
docker compose up -d
for i in $(seq 60); do
  docker exec bazaarpulse-db pg_isready -q -h localhost -U bazaarpulse && break
  [ "$i" = 60 ] && { echo "The database did not start. Try: docker compose logs db"; exit 1; }
  sleep 1
done

echo "[2/5] Tables"
if [ "$(db -Atc "select to_regclass('public.holders') is not null")" = "f" ]; then
  docker cp database/. bazaarpulse-db:/database
  db -q -1 -f /database/run_all.sql
fi

echo "[3/5] Sample data"
if [ "$(db -Atc 'select count(*) from holders')" = "0" ]; then
  (cd ai-service && python3 -m pip install -q -r requirements.txt && DATABASE_URL="$URL" python3 -m data_gen.generate)
fi

echo "[4/5] Packages and demo logins"
install backend
install frontend
if [ ! -f backend/.env ]; then
  printf 'DATABASE_URL=%s\nJWT_SECRET=local-dev-only-%s\n' "$URL" "$(date +%s%N)" > backend/.env
fi
if [ "$(db -Atc 'select count(*) from users')" = "0" ]; then
  (cd backend && npm run -s seed:demo)
fi

echo "[5/5] Starting. Open ports 3000 (add /api/docs) and 5173 from the Ports tab."
trap 'trap - EXIT INT TERM; kill 0' EXIT INT TERM
(cd backend && npm run start:dev) &
(cd frontend && npm run dev) &
wait
