# Bazaar Barometer, citizen reports and Bangla (Dec 18)

```
Citizen (no login) ─▶ GET  /public/barometer ─▶ ledger + imports + prices + report count
                   ─▶ GET  /public/rumour    ─▶ news_events (radar) + days of supply
                   ─▶ POST /public/reports   ─▶ citizen_reports ─▶ GET /reports/summary ─▶ regulator dashboard
```

## Rules

- **A simulation is never shown to the public.** Only real alerts change the barometer.
- **During a real shock the public sees the cautious number:** imports that may not arrive are left out.
  It equals the simulator's "after" number.
- **The rumour check does not spread rumours.** A headline appears only if the AI is confident or a regulator
  confirmed it, for at most 45 days, and disappears when the regulator closes the alert.
- **No data is not zero.** A commodity without ledger entries says "No data yet", never "0 days".
- **Reports are anonymous.** Only price, item, division and time are stored.
- **Reports are limited** to 20 per visitor per 10 minutes (`REPORTS_PER_10_MIN`), kept in memory.
  A price more than 10 times outside the fair range is refused as a typing mistake.
- **Alerts are stored in English and Bangla** (`title_bn`, `body_bn`, `reason_bn`). The backend adds these columns to an
  older database when it starts. Older alerts show the English text.

## Limits (say these openly to judges)

- Reports are not verified. They are a signal next to the AI hoarding alert, not an input of the hoarding model.
- A very determined person can get around the limit. A real launch needs a CAPTCHA or phone check.
- The rumour check answers about the item, it does not read a rumour typed by the citizen.
- Stock, price and older report data are synthetic.

## Add a commodity

Insert it into `commodities` with its Bangla name. Barometer, rumour check, report form and alerts pick it up without code.
