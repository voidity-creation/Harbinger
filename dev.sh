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
else # database made by an older version: add what came later (safe to repeat)
  db -q < /dev/null -c "$(cat database/schema/06_bangla_alerts.sql)"
fi

echo "[3/5] Python packages and sample data"
PY="$HOME/.bazaarpulse-venv/bin/python"
[ -x "$PY" ] || python3 -m venv "$HOME/.bazaarpulse-venv"
"$PY" -m pip install -q -r ai-service/requirements.txt
if [ "$(db -Atc 'select count(*) from holders')" = "0" ]; then
  (cd ai-service && DATABASE_URL="$URL" "$PY" -m data_gen.generate)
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

echo "[5/5] Starting. Wait about 30 seconds, then open port 5173 from the Ports tab."
# The website sends /api requests to the backend through port 5173, so only that port has to be opened.
cat > frontend/node_modules/.dev.vite.config.mjs <<'EOF'
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: { host: true, port: 5173, strictPort: true, allowedHosts: true, proxy: { '/api': 'http://localhost:3000' } },
});
EOF
trap 'trap - EXIT INT TERM; kill 0' EXIT INT TERM
(cd ai-service && exec "$PY" -m uvicorn app.main:app --port 8000) &
(cd backend && AI_SERVICE_URL=http://localhost:8000 AI_SERVICE_KEY= npm run start:dev) &
(cd frontend && VITE_USE_MOCK=false VITE_API_URL=/api npx vite --config node_modules/.dev.vite.config.mjs) &
wait
