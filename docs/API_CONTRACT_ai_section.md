# AI service contract (internal, called only by backend)

Base URL: `{AI_SERVICE_URL}` e.g. `http://localhost:8000`. Test page: `{AI_SERVICE_URL}/docs`.
Optional header `X-AI-Key` when `AI_SERVICE_KEY` is set. Details and SQL: `ai-service/BACKEND_INTEGRATION.md`.

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/health` | – | `{ "ok": true, "service", "version", "models": { "forecaster": { "loaded", "version" }, "hoardingDetector": { "loaded", "version" } } }` |
| POST | `/forecast` | `{ "commodityId", "divisionId"?, "history": [{ "date", "stockT", "dailyDemandT", "pipelineT", "price"? }], "horizonDays": 60, "scenario"?: "normal"\|"shock", "pipelineLostT"?, "pipelineLostPct"?, "gapThresholdDays"?: 30 }` | `{ "commodityId", "divisionId", "scenario", "modelVersion", "horizonDays", "currentDaysOfSupply", "daysOfSupply": [{ "date", "value", "lower", "upper" }], "gapDate": "2026-12-30"\|null, "gapThresholdDays", "mape": 0.047\|null, "usedFallback" }` |
| POST | `/anomaly/score` | `{ "commodityId", "holders": [{ "holderId", "series": [{ "date", "stockT", "outflowT" }] }], "priceChangePct": 18 }` | `[{ "holderId", "score": 0.92, "level": "red"\|"amber"\|"none", "reasons": ["No stock sold for 21 days", "..."], "reasonsBn": ["..."], "signals": {...}\|null }]` (sorted, highest first) |
| POST | `/radar/classify` | `{ "headline" }` | `{ "commodityId"\|null, "country"\|null, "eventType", "confidence" }` *(Dec 17)* |

Changes from v1 (all additive, old fields unchanged): forecast points gained `lower`/`upper`; `/forecast` accepts
`scenario`, `pipelineLostT`/`pipelineLostPct`, `gapThresholdDays` and returns `currentDaysOfSupply`, `modelVersion`,
`usedFallback`; `/anomaly/score` results gained `level`, `reasonsBn`, `signals`; `/health` lists the loaded models.
