# Shock radar, shock simulator and alerts (Dec 17)

```
News headline ─▶ POST /api/shock/radar/check ─▶ AI service /radar/classify ─▶ news_events
                                                        │ ban / restriction
                                                        ▼
"Simulate" button ─▶ POST /api/shock/simulate ─▶ remove that country's shipments from the pipeline
                                                 ─▶ days of supply (national + 8 divisions)
                                                 ─▶ AI /forecast, scenario "shock" ─▶ forecasts
                                                 ─▶ alerts + alert_reasons ─▶ regulator acts
```

## API (role: regulator or admin)

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/shock/sources?commodity=sugar` | – | `[{ country, qtyT, shipments }]` contracted imports per country |
| POST | `/shock/simulate` | `{ commodityId, country?, pipelineLostPct? = 100, saveAlerts? = true }` | `{ before, after, daysLost, pipelineLostT, divisions, forecast, newAlerts, updatedAlerts }` |
| POST | `/shock/simulate/reset` | – | `{ removedAlerts }` (only simulation alerts) |
| GET | `/shock/radar?limit=20&onlyEvents=true` | – | news events, newest first |
| POST | `/shock/radar/check` | `{ headline, source?, url? }` | event + `note` + `impacts`. 503 if the AI is down |
| POST | `/shock/radar/:id/confirm` | `{ eventType, commodityId?, country? }` | a person decides when the AI was unsure |
| POST | `/shock/radar/poll` | – | reads the RSS feeds in `RADAR_FEEDS` now |
| POST | `/alerts/:id/action` | `{ action }` | only actions in the alert's `allowedActions`; 409 if already handled |

Alerts also return `allowedActions`, `actionedByName`, `simulated`, `newsHeadline`.
`/dashboard/overview` also returns `activeShock`, and `status: "shock"` while one is active (at most 14 days).
AI service `/forecast` also accepts `newOrdersLostTPerDay` (shock only).

## How it decides

- **Export ban:** all contracted shipments from that country are lost. **Restriction:** 50% (assumption, `RADAR_RESTRICTION_LOSS_PCT`).
  **Duty:** shipments still arrive, so only a watch alert.
- **The forecast** also removes the orders normally placed with that country (average of the last 90 days) and assumes
  that no other country replaces them. It is the cautious case.
- **Confidence below 0.5:** no alert until a regulator confirms the headline.
- **Two shocks add up.** Closing an import alert ("shock is over") removes it from the calculation.
- **The same alert is never stored twice.** An open one is updated with the newest numbers.
- **Simulation alerts** start with "Simulation ·" and can be reset. The stock ledger and shipments are never changed.

## Radar accuracy

| Test | Event type correct |
|---|---|
| 29 real newspaper headlines (not trained on, but known while the rules were written, so an optimistic number) | 29 / 29 |
| 26 deliberately tricky headlines (never trained on or tuned for) | 19 / 26 |
| ...of these, the ones where the AI was confident (0.5 or more) | 12 / 13 |

## Assumptions and limits (say these openly to judges)

- Stock, shipment and price data are synthetic.
- Division demand is split by population share. Imports are assumed to be shared out the same way.
- "Notify ministry" and "Send to DNCRP" store who did what and when. They do not send an email or message.
- Alert texts are stored in English; the screen labels are in both languages.

## Add a commodity

Insert it into `commodities`: the radar finds it by its English or Bangla name straight away. For more words
(for example "palm oil" for `oil`), add them to `ai-service/app/data/radar_lexicon.json`. No retraining.
