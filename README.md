# BazaarPulse

**Team Harbinger · Aethermind 2026 · Category: Daily Goods (FMCG) & Retail · UN SDG Target 2.c**

> AI that sees essential-goods shortages *before* they hit the bazaar.

BazaarPulse is a live national stock ledger for essential goods (onion, edible oil, sugar, and more), plus AI early warning. Cold storages, importers and shops log stock movements. BazaarPulse fuses them into one national picture, forecasts shortfalls, flags possible hoarding and watches the news for export shocks. Regulators can then release stock and time imports **weeks earlier**, and citizens can check real supply before panic-buying.

![Regulator dashboard after a simulated export ban](docs/screenshots/dashboard-shock.png)

---

## ⚠️ Round 1 scope: static frontend prototype

This repository currently contains **only the static frontend mockup and documentation**, as required by Aethermind 2026 Rules §3.2 and §5.3.

- No backend, database, API or AI/ML code exists in this repository before **11 December 2026, 12:00 PM**.
- **All numbers shown in the app are hard-coded sample data** (`src/data.ts`) for demonstration. They are not live and not connected to any service.
- The "AI" outputs on screen (forecasts, hoarding signals, news radar) are pre-written sample results that show the planned user experience.

## Screens

| Route | Screen | What it shows |
|---|---|---|
| `#/` | Landing page | Problem, how it works, links to each view |
| `#/dashboard` | **Regulator dashboard** | Days of supply per commodity and division, price trend, alerts, and the **"Simulate export ban"** demo |
| `#/trader` | Trader stock entry | Log stock in/out, get a digital stock receipt, see your ledger and an estimate of your next 14 days of sales |
| `#/barometer` | Public Bazaar Barometer | Days of supply, fair price range, rumour check, report overcharging |

Every screen has an **English / বাংলা** toggle and works on phones and desktops.

### 60-second demo path
1. Open **Regulator** and point out that sugar shows 58 days of supply (Stable).
2. Press **⚡ Simulate export ban (sugar)**. The shock radar appears, sugar drops to **41 days**, Chattogram turns red, and the price chart spikes.
3. Show the alerts: **hoarding signal** (warehouse not releasing stock while prices rise) and the **suggested release** from Dhaka to Chattogram.
4. Switch to **Bazaar Barometer**, tap "Will sugar run out?", and show the calm, factual answer citizens get.
5. Toggle **বাংলা**.

## Tech stack

| Layer | Round 1 (now) | Build phase (from 11 Dec) |
|---|---|---|
| Frontend | React 19 + TypeScript, Vite, plain CSS | same |
| Hosting | Render (static site) | Render |
| API | n/a | NestJS (TypeScript) |
| AI service | n/a | Python (FastAPI): supply-gap forecaster, hoarding anomaly detector, Bangla news classifier |
| Database | n/a | PostgreSQL (append-only stock ledger) |

No UI or chart libraries are used. Charts are hand-written SVG.

## Run locally

Requires Node.js 18 or newer (20 recommended).

```bash
npm install
npm run dev        # opens http://localhost:5173
npm run build      # production build into dist/
npm run typecheck  # optional TypeScript check
```

## Deploy on Render (static site)

1. Push this repository to GitHub (public).
2. On [render.com](https://render.com) choose **New → Static Site** and connect the repository.
3. Settings:
   - **Build Command:** `npm install && npm run build`
   - **Publish Directory:** `dist`
4. Click **Create Static Site**. Render gives you a public URL like `https://bazaarpulse.onrender.com`.

The app uses hash routes (`#/dashboard`), so no redirect or rewrite rules are needed.

## Data sources behind the problem statement

- Consumers Association of Bangladesh estimate of Tk 3.5 crore/day extra onion spending (UNB / Daily Sun, Nov 2025)
- Edible oil import dependence and importer concentration (The Daily Star; BTTC)
- Sugar import dependence, ~20 lakh tonnes a year (BTTC via The Daily Star)
- Onion production and demand (Department of Agricultural Extension via BSS)
- UN SDG indicator 2.c.1, Indicator of Food Price Anomalies (UN Statistics Division / FAO)

## AI and third-party tools used (Rules §7.2)

- **Claude (Anthropic)** was used to help research the problem statement, draft the pitch deck, and generate parts of this frontend code. The team reviewed and edited the output.
- **Google Fonts**: Inter, Poppins, Noto Sans Bengali.
- **React**, **Vite**, **TypeScript**: open-source libraries.
- No images or videos in this repository are AI-generated. Screenshots in `docs/screenshots` are captures of this app.

*(Team: update this section whenever you use another AI tool or outside API.)*

## Team Harbinger

<!-- Add member names, universities and GitHub usernames here -->
- Member 1: SAMIEW MAHMUD KAVIEW
- Member 2: MOHAMMAD MASHRAFI RAHMAN
- Member 3: PROKRITI MARIOM

## License

[MIT](LICENSE) © 2026 Team Harbinger
