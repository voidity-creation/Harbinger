# BazaarPulse: system architecture

![System architecture](images/system_architecture.png)

Database design: [EER diagram](../database/diagrams/eer_diagram.png) · [Schema diagram](../database/diagrams/schema_diagram.png)

## 1. Where everything runs

| Part | Folder | Owner | Runs on (Demo Day) | Runs on (your laptop) | Talks to |
|---|---|---|---|---|---|
| Web app | `frontend/` | C | Render **Static Site** | `npm run dev` → http://localhost:5173 | backend via `VITE_API_URL` |
| REST API + scheduled jobs | `backend/` | A | Render **Web Service (Node)** | `npm run start:dev` → http://localhost:3000/api (docs at `/api/docs`) | PostgreSQL via `DATABASE_URL`, AI via `AI_SERVICE_URL` |
| AI service | `ai-service/` | B | Render **Web Service (Python)** | `uvicorn app.main:app --reload --port 8000` → http://localhost:8000/docs | nothing (the backend calls it) |
| Database | `database/` | A runs it, all write it | Render **PostgreSQL** | PostgreSQL 16 on localhost:5432 | (everyone reads through the backend) |

**Rules that keep it simple**
- The **browser only talks to the backend**, never to the database or the AI service directly.
- **Only the backend writes to the database** during normal use. The AI service is *stateless*: it receives data, returns answers, and the backend saves them. (Exception: B's one-time `data_gen` and `training` scripts read and write PostgreSQL directly from a laptop.)
- **Secrets live in `.env` files and Render environment variables, never in Git.** Each folder has a `.env.example` showing which variables it needs.

## 2. The main flows (numbers match the diagram)

```
① LOGIN
   Browser ─POST /api/auth/login─▶ auth.controller ─▶ auth.service ─SQL─▶ users (bcrypt check)
   ◀──────────── { token (JWT), user { role } } ─────────────
   Every later request sends:  Authorization: Bearer <token>

② TRADER LOGS STOCK
   Trader page ─POST /api/trader/movements─▶ trader.service ─INSERT─▶ stock_movements
                                                 │   (DB trigger blocks stock-out > stock)
   ◀───────────────── receipt (lot code, qty, time) ──┘

③ REGULATOR DASHBOARD
   Dashboard ─GET /api/dashboard/overview─▶ dashboard.service ─SELECT─▶ v_national_supply + latest forecasts
             ─GET /api/dashboard/divisions─▶                 ─SELECT─▶ v_division_stock
             ─GET /api/prices · /api/alerts─▶ prices / alerts services

④ FORECAST JOB (every hour, inside backend)
   forecast.job ─SELECT history─▶ DB
                ─POST /forecast─▶ AI forecaster ─▶ { days of supply per day, gap date, MAPE }
                ─INSERT─▶ forecasts + forecast_points

⑤ HOARDING CHECK (every hour, inside backend)
   anomaly.job ─SELECT each holder's stock & outflow─▶ DB
               ─POST /anomaly/score─▶ AI hoarding detector ─▶ { score, reasons } per holder
               ─INSERT (score > 0.8)─▶ alerts + alert_reasons

⑥ SHOCK RADAR (news headline arrives)
   headline ─POST /api/shock/radar/check─▶ shock.service ─POST /radar/classify─▶ AI news classifier
            ─INSERT─▶ news_events
            if export_ban/restriction ──▶ run ⑦ automatically + create 'shortage' alerts

⑦ SIMULATE EXPORT BAN (button on dashboard)
   Dashboard ─POST /api/shock/simulate─▶ shock.service: remove lost imports from pipeline
            ─POST /forecast (scenario=shock)─▶ AI ─▶ new days of supply
   ◀── { before, after, divisions, newAlerts } ── shown instantly on the dashboard

⑧ CITIZEN (no login)
   Barometer ─GET /api/public/barometer─▶ public.service ─SELECT─▶ v_national_supply + prices
             ─POST /api/public/reports─▶ INSERT citizen_reports (also a signal for ⑤)
             ─GET /api/public/rumour─▶ latest news_event + days of supply

⑨ REGULATOR ACTS ON AN ALERT
   Alert card ─POST /api/alerts/:id/action─▶ alerts.service ─UPDATE─▶ alerts (status, action, who, when)
```

## 3. Folder structure

```
bazaarpulse/
├── README.md                    project overview + links to diagrams
├── LICENSE                      MIT
├── .gitignore  .env.example  docker-compose.yml
│
├── docs/                        ── shared documentation ──
│   ├── ARCHITECTURE.md          this file
│   ├── API_CONTRACT.md          every endpoint + JSON shape (the "connection")
│   ├── TEAM_PLAN.md             who owns what, day-by-day plan
│   └── images/system_architecture.png/.svg
│
├── database/                    ── PostgreSQL (A runs it; A, B, C wrote parts) ──
│   ├── schema/01…05_*.sql       tables, views, triggers (run in order)
│   ├── seed/01_reference_data.sql
│   ├── diagrams/eer_diagram.png/.svg · schema_diagram.png/.svg
│   └── run_all.sql  reset.sql  README.md
│
├── frontend/                    ── React + TypeScript (Person C) ──
│   ├── index.html  package.json  vite.config.ts  tsconfig.json  .env.example
│   └── src/
│       ├── main.tsx  App.tsx  styles.css  i18n.tsx               (already exist)
│       ├── api/        types.ts  client.ts  endpoints.ts  mock.ts       NEW
│       ├── auth/       AuthContext.tsx  LoginPage.tsx  RequireRole.tsx  NEW
│       ├── components/ Nav.tsx  Ui.tsx (exist) · Loading.tsx  ErrorBox.tsx (NEW)
│       └── pages/      Landing  Dashboard  Trader  Barometer (exist; get wired to api/)
│
├── backend/                     ── NestJS + TypeScript (Person A) ──
│   ├── package.json  tsconfig.json  nest-cli.json  .env.example  (created by `nest new` on Day 1)
│   └── src/
│       ├── main.ts  app.module.ts
│       ├── db/          db.module.ts  db.service.ts
│       ├── auth/        module · controller · service · jwt.strategy · roles.decorator · roles.guard · dto/
│       ├── commodities/ module · controller · service
│       ├── dashboard/   module · controller · service
│       ├── prices/      module · controller · service
│       ├── trader/      module · controller · service · dto/
│       ├── alerts/      module · controller · service
│       ├── shock/       module · controller · service
│       ├── public/      module · controller · service
│       ├── ai-client/   module · service            (backend → AI service)
│       ├── jobs/        jobs.module · forecast.job · anomaly.job
│       └── scripts/     seed-users.ts
│
└── ai-service/                  ── Python + FastAPI (Person B) ──
    ├── requirements.txt  .env.example
    ├── app/
    │   ├── main.py  schemas.py
    │   ├── routers/   health.py  forecast.py  anomaly.py  radar.py          (HTTP layer)
    │   └── models/    forecaster.py  anomaly_detector.py  news_classifier.py (AI logic)
    ├── data_gen/      config.py  generate.py          (synthetic data → PostgreSQL)
    ├── training/      train_forecaster.py  train_anomaly.py  train_classifier.py  headlines_labeled.csv
    ├── artifacts/     *.joblib  (trained models, committed so Render can load them)
    └── tests/         test_forecast.py  test_anomaly.py  test_radar.py
```

Pattern inside the backend: **controller** (HTTP route, checks role) → **service** (logic + SQL via `db.service`) → database.
Pattern inside the AI service: **router** (HTTP) → **model** (AI logic) → answer.

## 4. File-by-file map

### frontend/ (Person C)
| File | Owner | Day | What it does | Connects to |
|---|---|---|---|---|
| `src/api/types.ts` | C | Dec 13 | TypeScript types that mirror docs/API_CONTRACT.md (Commodity, OverviewItem, Alert, Movement…). | Imported by api/endpoints.ts, api/mock.ts and every page. |
| `src/api/client.ts` | C | Dec 13 | fetch wrapper: base URL from VITE_API_URL, adds 'Authorization: Bearer <token>', turns errors into readable messages. | Used by api/endpoints.ts. Talks to backend/src/main.ts (/api prefix). |
| `src/api/endpoints.ts` | C | Dec 13–18 | One typed function per endpoint (login, getOverview, getDivisions, getPrices, getAlerts, actOnAlert, getMyStock, getMyMovements, createMovement, simulateShock, checkHeadline, getBarometer, sendReport, getRumour). If VITE_USE_MOCK=true they return api/mock.ts data instead. | Called by pages/*. Calls api/client.ts. |
| `src/api/mock.ts` | C | Dec 13 | Sample responses in the exact contract shape (move the numbers from src/data.ts here). Lets C build screens before the backend is ready. | Used by api/endpoints.ts in mock mode. |
| `src/auth/AuthContext.tsx` | C | Dec 14 | Holds the logged-in user + JWT (in memory, optional localStorage), login() and logout(). | Wraps <App/> in main.tsx. Calls endpoints.login → backend auth.controller.ts. |
| `src/auth/LoginPage.tsx` | C | Dec 14 | Email + password form; on success sends regulators to #/dashboard and traders to #/trader. | Route '#/login' in App.tsx. |
| `src/auth/RequireRole.tsx` | C | Dec 14 | Shows the page only if the user has the right role, else redirects to login. | Wraps Dashboard (regulator) and Trader (trader) in App.tsx. |
| `src/components/Loading.tsx` | C | Dec 16 | Spinner / skeleton shown while data loads. | Used by pages/*. |
| `src/components/ErrorBox.tsx` | C | Dec 16 | Friendly error message with a Retry button. | Used by pages/*. |
| `.env.example` | C | Dec 13 | VITE_API_URL=http://localhost:3000/api · VITE_USE_MOCK=true | Copy to frontend/.env (never commit .env). |

### backend/ (Person A)
| File | Owner | Day | What it does | Connects to |
|---|---|---|---|---|
| `src/main.ts` | A | Dec 13 | Starts NestJS: global prefix /api, CORS for the frontend URL, validation pipe, Swagger at /api/docs. | Entry point. Loads app.module.ts. |
| `src/app.module.ts` | A | Dec 13 | Root module: imports every feature module below + ScheduleModule + ConfigModule. | Loaded by main.ts. |
| `src/db/db.module.ts` | A | Dec 13 | Global module that provides DbService to every other module. | Imported by app.module.ts. |
| `src/db/db.service.ts` | A | Dec 13 | node-postgres (pg) Pool using DATABASE_URL; query(sql, params) helper. All SQL goes through here. | Used by every *.service.ts. Talks to PostgreSQL (database/). |
| `src/auth/auth.module.ts` | A | Dec 14 | Wires JWT + controller + service. | Imported by app.module.ts. |
| `src/auth/auth.controller.ts` | A | Dec 14 | POST /auth/login, GET /auth/me. | Called by frontend AuthContext. Uses auth.service.ts. |
| `src/auth/auth.service.ts` | A | Dec 14 | Checks email + bcrypt password against users table, signs JWT {userId, role, holderId}. | Uses db.service.ts (users). |
| `src/auth/jwt.strategy.ts` | A | Dec 14 | Reads and verifies the Bearer token on protected routes. | Used by guards. |
| `src/auth/roles.decorator.ts` | A | Dec 14 | @Roles('regulator') decorator. | Used on controllers. |
| `src/auth/roles.guard.ts` | A | Dec 14 | Blocks a route if the user's role is not allowed. | Applied with @UseGuards on controllers. |
| `src/auth/dto/login.dto.ts` | A | Dec 14 | Validated body: email, password. | auth.controller.ts |
| `src/commodities/commodities.module.ts` | A | Dec 14 | Feature module. | app.module.ts |
| `src/commodities/commodities.controller.ts` | A | Dec 14 | GET /commodities. | frontend endpoints.ts |
| `src/commodities/commodities.service.ts` | A | Dec 14 | SELECT from commodities. | db.service.ts |
| `src/dashboard/dashboard.module.ts` | A | Dec 14 | Feature module. | app.module.ts |
| `src/dashboard/dashboard.controller.ts` | A | Dec 14 | GET /dashboard/overview, GET /dashboard/divisions?commodity= (role: regulator). | frontend Dashboard page |
| `src/dashboard/dashboard.service.ts` | A | Dec 14–15 | Reads v_national_supply + v_division_stock + latest forecast; works out status stable/watch/shock. | db.service.ts |
| `src/prices/prices.module.ts` | A | Dec 16 | Feature module. | app.module.ts |
| `src/prices/prices.controller.ts` | A | Dec 16 | GET /prices?commodity=&weeks=. | frontend Dashboard chart |
| `src/prices/prices.service.ts` | A | Dec 16 | Weekly averages from price_observations. | db.service.ts |
| `src/trader/trader.module.ts` | A | Dec 15 | Feature module. | app.module.ts |
| `src/trader/trader.controller.ts` | A | Dec 15 | GET /trader/stock, GET /trader/movements, POST /trader/movements (role: trader). | frontend Trader page |
| `src/trader/trader.service.ts` | A | Dec 15 | INSERT into stock_movements for the trader's own holder_id (from JWT); the DB trigger rejects over-stock outs → return 400. | db.service.ts |
| `src/trader/dto/create-movement.dto.ts` | A | Dec 15 | Validated body: lotCode?, direction, commodityId, qtyT, party?. | trader.controller.ts |
| `src/alerts/alerts.module.ts` | A | Dec 16 | Feature module. | app.module.ts |
| `src/alerts/alerts.controller.ts` | A | Dec 16 | GET /alerts?status=open, POST /alerts/:id/action (role: regulator). | frontend Dashboard alerts |
| `src/alerts/alerts.service.ts` | A | Dec 16 | Reads alerts + alert_reasons; createAlert() used by jobs and shock service; marks alerts actioned. | db.service.ts |
| `src/shock/shock.module.ts` | A | Dec 17 | Feature module. | app.module.ts |
| `src/shock/shock.controller.ts` | A | Dec 17 | POST /shock/simulate, GET /shock/radar, POST /shock/radar/check (role: regulator). | frontend 'Simulate export ban' |
| `src/shock/shock.service.ts` | A | Dec 17 | simulate(): recompute days of supply with lost imports + ask AI /forecast (scenario=shock). checkHeadline(): AI /radar/classify → save news_events → if ban, run simulate + create alerts. | ai-client.service.ts, alerts.service.ts, db.service.ts |
| `src/public/public.module.ts` | A | Dec 18 | Feature module. | app.module.ts |
| `src/public/public.controller.ts` | A | Dec 18 | GET /public/barometer, POST /public/reports, GET /public/rumour (no login; rate-limited). | frontend Barometer page |
| `src/public/public.service.ts` | A | Dec 18 | Barometer from v_national_supply + latest prices; saves citizen_reports; rumour = latest news_event + days of supply. | db.service.ts |
| `src/ai-client/ai-client.module.ts` | A | Dec 16 | Global module providing AiClientService. | app.module.ts |
| `src/ai-client/ai-client.service.ts` | A | Dec 16 | forecast(), scoreAnomalies(), classifyHeadline() → HTTP calls to AI_SERVICE_URL. If the AI service is down, returns a safe fallback so the API never crashes. | Called by jobs/* and shock.service.ts. Talks to ai-service/app/routers/*. |
| `src/jobs/jobs.module.ts` | A | Dec 16 | Registers scheduled jobs. | app.module.ts |
| `src/jobs/forecast.job.ts` | A | Dec 16 | Every hour (and on demand): load history per commodity/division → AI /forecast → save forecasts + forecast_points. | ai-client.service.ts, db.service.ts |
| `src/jobs/anomaly.job.ts` | A | Dec 16 | Every hour: build each holder's stock/outflow series → AI /anomaly/score → create 'hoarding' alerts (score > 0.8) with reasons. | ai-client.service.ts, alerts.service.ts |
| `src/scripts/seed-users.ts` | A | Dec 14 | Creates demo logins (1 regulator, 3 traders linked to holders) with bcrypt-hashed passwords. | Run once: npm run seed:users. Writes to users table. |
| `.env.example` | A | Dec 13 | DATABASE_URL=… · JWT_SECRET=… · AI_SERVICE_URL=http://localhost:8000 · FRONTEND_URL=http://localhost:5173 · PORT=3000 | Copy to backend/.env. |

### ai-service/ (Person B)
| File | Owner | Day | What it does | Connects to |
|---|---|---|---|---|
| `requirements.txt` | B | Dec 13 | fastapi, uvicorn, pydantic, numpy, pandas, scikit-learn, joblib, psycopg[binary], python-dotenv, pytest | pip install -r requirements.txt |
| `.env.example` | B | Dec 13 | DATABASE_URL=… (only needed by data_gen and training) | Copy to ai-service/.env. |
| `app/main.py` | B | Dec 14 | Creates the FastAPI app, includes the routers, loads model files from artifacts/ at startup. | Started with: uvicorn app.main:app --reload --port 8000 |
| `app/schemas.py` | B | Dec 14 | Pydantic request/response models, exactly the AI part of docs/API_CONTRACT.md. | Imported by routers/*. |
| `app/routers/health.py` | B | Dec 14 | GET /health → {ok: true}. | Render health check, backend ai-client. |
| `app/routers/forecast.py` | B | Dec 14–15 | POST /forecast → models/forecaster.py. | Called by backend forecast.job.ts and shock.service.ts. |
| `app/routers/anomaly.py` | B | Dec 16 | POST /anomaly/score → models/anomaly_detector.py. | Called by backend anomaly.job.ts. |
| `app/routers/radar.py` | B | Dec 17 | POST /radar/classify → models/news_classifier.py. | Called by backend shock.service.ts. |
| `app/models/forecaster.py` | B | Dec 15 | Supply-gap forecaster: features (stock, outflow trend, pipeline, season, price) → days of supply for each future day + gap date + MAPE. | Uses artifacts/forecaster.joblib. |
| `app/models/anomaly_detector.py` | B | Dec 16 | Hoarding detector: Isolation Forest on outflow-vs-seasonal features + rule checks; returns score and human-readable reasons. | Uses artifacts/anomaly.joblib. |
| `app/models/news_classifier.py` | B | Dec 17 | Shock radar: TF-IDF + logistic regression (Bangla + English) → event type; keyword/entity rules → commodity + country. | Uses artifacts/news_classifier.joblib. |
| `data_gen/config.py` | B | Dec 13 | Calibration numbers: national demand, seasonality, number of holders per division, import shares. | Imported by generate.py. |
| `data_gen/generate.py` | B | Dec 13 | Creates realistic synthetic data (holders, 6 months of stock_movements, import_shipments, price_observations, a few planted hoarders) and INSERTs it into PostgreSQL. | Run once: python -m data_gen.generate. Writes to database/ tables. |
| `training/train_forecaster.py` | B | Dec 15 | Reads history from PostgreSQL, trains, prints MAPE, saves artifacts/forecaster.joblib. | python -m training.train_forecaster |
| `training/train_anomaly.py` | B | Dec 16 | Trains the hoarding detector, checks it finds the planted hoarders, saves artifacts/anomaly.joblib. | python -m training.train_anomaly |
| `training/train_classifier.py` | B | Dec 17 | Trains the headline classifier from headlines_labeled.csv, saves artifacts/news_classifier.joblib. | python -m training.train_classifier |
| `training/headlines_labeled.csv` | B | Dec 17 | ~200 example headlines (Bangla + English) labelled export_ban / export_restriction / duty_hike / none. | Used by train_classifier.py. |
| `tests/test_forecast.py` | B | Dec 15 | pytest: /forecast returns the right shape and sensible numbers. | pytest |
| `tests/test_anomaly.py` | B | Dec 16 | pytest: planted hoarder gets a high score. | pytest |
| `tests/test_radar.py` | B | Dec 17 | pytest: a ban headline is classified as export_ban. | pytest |

## 5. Running the whole system locally (evening integration test)

Open 3 terminals (PostgreSQL already running as a Windows service):

| Terminal | Folder | Command |
|---|---|---|
| 1 | `ai-service/` | `uvicorn app.main:app --reload --port 8000` |
| 2 | `backend/` | `npm run start:dev` |
| 3 | `frontend/` | `npm run dev` (with `VITE_USE_MOCK=false`) |

Then open http://localhost:5173 and walk through flows ① to ⑨.

## 6. Deployment map (Render)

| Render service | Root directory | Build command | Start command | Environment variables |
|---|---|---|---|---|
| Static Site | `frontend` | `npm install && npm run build` | (publish dir `dist`) | `VITE_API_URL` |
| Web Service (Node) | `backend` | `npm install && npm run build` | `npm run start:prod` | `DATABASE_URL`, `JWT_SECRET`, `AI_SERVICE_URL`, `FRONTEND_URL` |
| Web Service (Python) | `ai-service` | `pip install -r requirements.txt` | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` | (none needed) |
| PostgreSQL | – | – | – | gives `DATABASE_URL` to the backend (use the **Internal** URL) |
