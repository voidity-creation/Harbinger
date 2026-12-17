# BazaarPulse AI service (Person B)

Python + FastAPI service with three AI models, called **only by the backend**:

| Endpoint | Model | Called by (backend) | Saved by the backend into |
|---|---|---|---|
| `GET /health` | – | Render health check, `ai-client` | – |
| `POST /forecast` | **Supply-gap forecaster**: days of supply for the next 60 days, gap date, error (MAPE) | `forecast.job` (hourly), `shock.service` (what-if) | `forecasts` + `forecast_points` |
| `POST /anomaly/score` | **Hoarding detector**: 0–1 score + reasons (English and Bangla) per holder | `anomaly.job` (hourly) | `alerts` + `alert_reasons` (score > 0.8) |
| `POST /radar/classify` | **Shock radar**: news headline (English/Bangla) → export ban, restriction, duty or none + commodity + country | `shock.service` | `news_events` (+ `alerts`) |

The service is **stateless**: it never reads or writes the database. The backend sends data and saves the answers.
**Backend developers:** see [BACKEND_INTEGRATION.md](BACKEND_INTEGRATION.md) for the exact SQL and JSON.

## Folder structure

```
ai-service/
├── README.md                  this file
├── BACKEND_INTEGRATION.md     for Person A: SQL to build requests, what to save where
├── requirements.txt           Python packages (scikit-learn pinned to match the model files)
├── .env.example               DATABASE_URL (training only), optional AI_SERVICE_KEY
├── app/                       ── the web API (what runs on Render) ──
│   ├── main.py                creates the FastAPI app, loads models at start-up
│   ├── config.py              settings (thresholds, file paths)
│   ├── schemas.py             request/response shapes = the AI part of docs/API_CONTRACT.md
│   ├── security.py            optional X-AI-Key check
│   ├── routers/               HTTP layer: health.py · forecast.py · anomaly.py
│   └── models/                AI logic: forecaster.py · anomaly_detector.py · registry.py (loads files)
├── training/                  ── run on a laptop, needs PostgreSQL with data ──
│   ├── history.py             SQL that turns the ledger into daily series
│   ├── train_forecaster.py    trains + tests the forecaster → artifacts/forecaster.joblib
│   └── train_anomaly.py       trains + tests the hoarding detector → artifacts/anomaly.joblib
├── artifacts/                 trained model files + *_metrics.json (committed, Render loads them)
├── data_gen/                  synthetic data generator (Dec 13)
└── tests/                     pytest: forecaster, hoarding detector, API, data generator
```

Pattern: **router** (HTTP, validation) → **model** (AI logic) → answer. Training and the API share the same
feature code in `app/models/`, so the models see exactly the same numbers in training and in production.

## Run it

From the `ai-service/` folder:

```bash
python -m venv .venv
.venv\Scripts\activate                  # Windows   (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt

python -m pytest tests                  # 28 checks, no database needed
uvicorn app.main:app --reload --port 8000
```

Open **http://localhost:8000/docs**, click an endpoint → **Try it out** → **Execute**.
`/health` should show both models `"loaded": true`.

The trained model files are already in `artifacts/`, so you **don't need to train** to run the service.

### Re-train (only after the data or the model code changes)

Needs PostgreSQL with the schema and synthetic data (`database/run_all.sql`, then `python -m data_gen.generate`),
and `ai-service/.env` with `DATABASE_URL`.

```bash
python -m training.train_forecaster     # ~25 s, prints the test table, saves artifacts/forecaster.joblib
python -m training.train_anomaly        # ~15 s, checks against data_gen/output/hoarding_labels.csv
```

Optional second check on an independently generated database (different holders and random numbers):
```bash
python -m training.train_anomaly --check-database-url postgresql://.../other_db --check-labels other_labels.csv
```
Then commit the new files in `artifacts/`.

## How the models work

### Supply-gap forecaster (`app/models/forecaster.py`)
- Works in **days of supply** = (stock + import pipeline) / daily demand. Because it never sees tonnes or commodity
  names, **one model serves every commodity**. A new commodity needs no new code.
- Features for each day: days of supply, pipeline share, change over 7/14/28 days, acceleration, pipeline trend,
  volatility, and price change over 7/28 days.
- Model: scikit-learn `HistGradientBoostingRegressor` (median), predicting the change h = 1…60 days ahead.
- **Band (lower/upper):** the middle 80% of the errors the model actually made on unseen test days, per horizon.
- **Shock what-if:** imports that won't arrive (`pipelineLostT` or `pipelineLostPct`) shift the whole path down by
  lost tonnes / daily demand. It's a transparent adjustment that doesn't rely on the model's judgement.
- **Fallback:** with no model file or < 29 days of history, it continues the 14-day trend (`"usedFallback": true`).

### Hoarding detector (`app/models/anomaly_detector.py`)
Compares each holder's last **21 days** with **its own** previous 60 days, so small shops and big cold storages are
judged fairly. Signals: sales vs normal, days without a sale, stock vs normal, buying vs normal sales, share of days it
actually had stock, and whether stock went down during the period.

`score = 0.35 × unusualness (Isolation Forest, as a percentile) + 0.65 × hoarding evidence (rules)`

Hoarding evidence is high only when **sales are suppressed while stock was available** AND stock was **accumulated, is
still being bought, or is held back while prices rise**. Design choices found by testing:
- *"You can't hoard what you don't have"*: an importer waiting for its next ship sells little because it has little.
- *Stock going down = releasing*: an importer selling down a fresh shipment isn't hoarding.
- *Robust "normal"* (a typical busy week, median stock): otherwise a long-running hoarder's quiet weeks slowly
  become its own "normal" and the score fades.
- *A complete stop (no buying, no selling)* gets at most amber, with the reason "could be a pause (e.g. repairs),
  check before acting".

## Test results (synthetic data, Jun 18 – Dec 14 2026)

### Forecaster: error on 60 days it never saw (MAPE, lower is better)

| | **Model** | Persistence (stays the same) | Trend-14 |
|---|---|---|---|
| National, all | **4.7%** | 6.1% | 9.9% |
| Onion | **3.6%** | 9.2% | 7.0% |
| Sugar | **3.9%** | 5.9% | 15.5% |
| Oil | 6.6% | **3.3%** | 7.2% |
| 1–7 days ahead | 3.2% | **2.7%** | 3.1% |
| 15–30 days ahead | **5.1%** | 6.6% | 10.2% |
| 31–60 days ahead | **5.6%** | 9.4% | 18.4% |

80% band: about −3%/+7% at 1–7 days, widening to −5%/+12% at 31–60 days.
Re-running everything on a second dataset (seed 7) gave the same picture: model 3.8% vs persistence 4.9%.

### Hoarding detector (answer key: 4 planted hoarders + 1 innocent repair pause)

| | Training database | **Unseen database** |
|---|---|---|
| Hoarders red (score ≥ 0.8) on the last day | 4 / 4 | 4 / 4 |
| False red alerts on the last day (of ~350 holder-commodity pairs) | 0 | 0 |
| Non-hoarders that got a red alert on any of the last 45 days | 0 | 0 |
| Repair pause | 0.59 (no alert) | 0.65 (amber, "check before acting") |
| Days from start of hoarding to first red alert | 13–16 | 14–16 |

Ablation on the last day: rules only catch 4/4 with 0 false alarms. Isolation Forest only catches 2/4 with
7–12 false alarms.

## Limitations (say these before the judges find them)

1. **All numbers above come from synthetic data that we generated ourselves.** The hoarders were planted by our own
   generator, so catching them proves the pipeline works as designed, not real-world accuracy. Real accuracy has to
   be measured on real trader data and real enforcement cases.
2. **The forecaster isn't better everywhere.** For oil, and for the first week, "assume it stays the same" was more
   accurate. Its value is 2–8 weeks ahead, which is the range a regulator plans for.
3. **The forecaster can't predict a shock by itself.** Export bans come from news (the shock radar, Dec 17). The
   what-if adjustment for lost imports is a simple, explainable rule.
4. **Six months of history can't teach yearly seasons.** Onion harvest (Mar–Apr) isn't in the data. In real use,
   cold storages buying heavily at harvest could look like hoarding. The fix is to compare with the same season
   last year once a year of data exists.
5. **In this data the Isolation Forest adds context, not accuracy.** The explainable rules do the detection. We keep
   the ML part as an "unusual for any reason" signal and ranking aid, and don't claim more.
6. Training pipeline history leaves out cancelled import orders (the schema doesn't store when they were cancelled).
   Division forecasts reuse the national model with the division's demand share.

## Deploy on Render (Web Service, Python)

| Setting | Value |
|---|---|
| Root Directory | `ai-service` |
| Build Command | `pip install -r requirements.txt` |
| Start Command | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
| Health Check Path | `/health` |
| Environment | `PYTHON_VERSION=3.12.8` (recommended, for repeatable builds). Optional `AI_SERVICE_KEY` (then the backend needs the same value) |

The backend then gets `AI_SERVICE_URL=https://<your-ai-service>.onrender.com`. Free instances sleep after inactivity,
so the first request after a while can take ~30–60 s. The backend's `ai-client` should allow a long timeout or use its
fallback.

## AI tools used
Model design, code and tests were written with Claude (Anthropic) and reviewed, run and committed by the team
(Rules §7.2).
