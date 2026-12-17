# BazaarPulse API contract (v1)

Base URL (backend): `{VITE_API_URL}` e.g. `http://localhost:3000/api`
All responses are JSON. Authenticated routes need header `Authorization: Bearer <token>`.
Roles: `regulator`, `trader`, `citizen` (public routes need no login).

## Auth
| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/auth/login` | `{ "email", "password" }` | `{ "token", "user": { "id", "name", "role" } }` |
| GET | `/auth/me` | – | `{ "id", "name", "role", "holderId"? }` |

## Commodities
`GET /commodities` →
```json
[{ "id": "sugar", "nameEn": "Sugar", "nameBn": "চিনি", "dailyDemandT": 5480,
   "fairPriceMin": 120, "fairPriceMax": 130, "priceUnit": "kg" }]
```

## Regulator dashboard (role: regulator)
| Method | Path | Returns |
|---|---|---|
| GET | `/dashboard/overview` | `[{ "commodityId", "stockT", "pipelineT", "daysOfSupply", "status": "stable"\|"watch"\|"shock", "forecastGapDays"? }]` |
| GET | `/dashboard/divisions?commodity=sugar` | `[{ "divisionId", "nameEn", "nameBn", "stockT", "stockDays", "daysOfSupply" }]` (stockDays = stock only, daysOfSupply = with imports on the way) |
| GET | `/forecasts/latest?commodity=sugar` | `{ "gapDate", "mape", "createdAt", "points": [{ "date", "value", "lower", "upper" }] }`, 404 until the hourly job has run |
| GET | `/prices?commodity=sugar&weeks=12` | `[{ "weekStart": "2026-09-14", "wholesale": 121, "retail": 126 }]` |
| GET | `/alerts?status=open` | `[{ "id", "type": "hoarding"\|"release"\|"import", "level": "red"\|"amber", "commodityId", "holderId"?, "title", "body", "confidence"?, "reasons": [] , "createdAt" }]` |
| POST | `/alerts/:id/action` | body `{ "action": "send_dncrp"\|"approve_release"\|"dismiss" }` → updated alert |

## Shock simulator & radar (role: regulator)
| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/shock/simulate` | `{ "commodityId", "pipelineLostPct": 100 }` | `{ "before": overview item, "after": overview item, "divisions": [...], "newAlerts": [...] }` |
| GET | `/shock/radar` | – | `[{ "id", "headline", "commodityId", "country", "eventType": "export_ban"\|"duty_hike"\|"none", "confidence", "detectedAt" }]` |
| POST | `/shock/radar/check` | `{ "headline" }` | classified event (calls AI service) |

## Trader (role: trader)
| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/trader/stock` | – | `[{ "commodityId", "stockT", "forecastDemandT14d" }]` |
| GET | `/trader/movements` | – | `[{ "id", "lotCode", "direction": "in"\|"out", "commodityId", "qtyT", "party", "createdAt" }]` |
| POST | `/trader/movements` | `{ "lotCode"?, "direction", "commodityId", "qtyT", "party"? }` | created movement (+ receipt fields). 400 if `out` > stock |

## Public (no login)
| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/public/barometer` | – | `[{ "commodityId", "nameEn", "nameBn", "priceUnit", "daysOfSupply"\|null, "status": "stable"\|"watch"\|"shock"\|"no_data", "importsAtRisk", "fairPriceMin", "fairPriceMax", "retailToday"\|null, "priceDate", "overchargeReports" }]` |
| GET | `/public/divisions` | – | `[{ "id", "nameEn", "nameBn" }]` |
| GET | `/public/rumour?commodity=sugar` | – | `{ "commodityId", "daysOfSupply", "status", "officialEvent": null\|{ "eventType", "country", "headline", "reportedAt" } }` |
| POST | `/public/reports` | `{ "divisionId", "commodityId", "pricePaid" }` | 201 `{ "accepted": true, "overBy": 9, "fairPriceMin", "fairPriceMax", "typicalInDivision" }`. 400 bad input, 429 too many |

`/trader/stock`: `forecastDemandT14d` = average daily sales of the last 4 weeks x 14 (simple rule, not AI), null with too little history.

## Citizen reports (role: regulator)
| Method | Path | Returns |
|---|---|---|
| GET | `/reports/summary?commodity=onion&days=14` | `{ "divisions": [{ "divisionId", "nameEn", "nameBn", "reports", "overcharged", "overchargedBefore", "avgOver", "openHoardingAlerts" }], "latest": [{ "id", "divisionId", "pricePaid", "overBy", "reportedAt" }] }` |

Alerts also return `titleBn`, `bodyBn`, `reasonsBn`; radar answers also return `noteBn`.

---

# AI service contract (internal, called only by backend)

Base URL: `{AI_SERVICE_URL}` e.g. `http://localhost:8000`

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/health` | – | `{ "ok": true }` |
| POST | `/forecast` | `{ "commodityId", "divisionId"?, "history": [{ "date", "stockT", "dailyDemandT", "pipelineT", "price" }], "horizonDays": 60 }` | `{ "daysOfSupply": [{ "date", "value" }], "gapDate": "2026-12-30"\|null, "mape": 0.11 }` |
| POST | `/anomaly/score` | `{ "commodityId", "holders": [{ "holderId", "series": [{ "date", "stockT", "outflowT" }] }], "priceChangePct": 18 }` | `[{ "holderId", "score": 0.92, "reasons": ["no outflow for 21 days", "3.4x slower than seasonal pattern"] }]` |
| POST | `/radar/classify` | `{ "headline" }` | `{ "commodityId"\|null, "country"\|null, "eventType", "confidence" }` |
