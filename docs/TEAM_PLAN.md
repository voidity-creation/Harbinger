# BazaarPulse: build-phase team plan (Dec 11–20)

## Repository layout (one repo, three folders)

```
bazaarpulse/
├── frontend/      React + TypeScript (Round 1 app moves here)   → owner: Person C
├── backend/       NestJS + Prisma + PostgreSQL                  → owner: Person A
├── ai-service/    Python + FastAPI + scikit-learn               → owner: Person B
├── docs/          TEAM_PLAN.md, API_CONTRACT.md
├── docker-compose.yml   local PostgreSQL
└── .env.example
```

**Rule:** you only edit files inside **your own folder** (plus `docs/` for agreed changes).
That way three people never edit the same file and Git conflicts are rare.

## Who owns what

| Person | Folder | Owns |
|---|---|---|
| A | `backend/` | Database tables (Prisma), login & roles, stock ledger, days-of-supply, alerts, shock simulator, calls to AI service |
| B | `ai-service/` | Synthetic data generator, forecaster, hoarding detector, shock radar (news classifier), FastAPI endpoints |
| C | `frontend/` + Render | Connect React to the API, login screen, live dashboard, Bangla text, Render deployment, demo & pitch |

## How the parts connect

```
Browser (React, frontend/)
   │  HTTP + JSON  (VITE_API_URL)
   ▼
NestJS API (backend/)  ──── SQL ───▶  PostgreSQL
   │  HTTP + JSON  (AI_SERVICE_URL)
   ▼
FastAPI AI service (ai-service/)
```

The **contract** between the parts is `docs/API_CONTRACT.md`. It lists every endpoint and the exact JSON
it returns. Everyone builds against it, so C can build screens while A is still writing the endpoint.
**If you need to change the contract, tell the team first and update the file in the same commit.**

## Daily Git routine (every person, every day)

```bash
git pull                      # 1. get teammates' latest work FIRST
# 2. add/update the files for your part (from Claude), run & test locally
git add <your-folder>/
git commit -m "backend: add login endpoint"   # 3. short, specific message
git push                      # 4. push from YOUR OWN GitHub account
```

- Commit **small pieces several times a day**, not one giant commit.
- Prefix messages with your area: `backend:`, `ai:`, `frontend:`, `docs:`.
- If `git push` is rejected, run `git pull` first, then push again.
- **Commit rule:** the team needs commits on at least 8 of the 10 build days, and every coder pushes from their own account.

## Day-by-day plan

| Day | A: backend | B: ai-service | C: frontend + deploy |
|---|---|---|---|
| Dec 13 | NestJS project, Prisma tables, seed script | Synthetic data generator (6 months, 8 divisions, 3 goods) | Move app into `frontend/`, API client + env config, login screen |
| Dec 14 | Auth (JWT) + roles, commodities & overview endpoints | FastAPI skeleton, `/forecast` v1 | Dashboard reads `/dashboard/overview` + divisions |
| Dec 15 | Movements (trader entry), days-of-supply calculation | Forecaster trained + accuracy (MAPE) | Trader screen saves to API; first Render deploy of all 4 services |
| Dec 16 | Prices, alerts endpoints, call AI `/forecast` | `/anomaly/score` hoarding detector | Alerts list + actions; loading/error states |
| Dec 17 | Shock simulator + radar events | `/radar/classify` news classifier | Real "Simulate export ban" flow |
| Dec 18 | Public barometer + reports endpoints | Tune models, explain outputs (reasons) | Barometer + reports connected; Bangla complete |
| Dec 19 | Bug fixes, validation, rate limits | Bug fixes, model files in repo | Full end-to-end test on Render |
| Dec 20 | Freeze | Freeze | Rehearse 8-min demo + 5-min pitch |

## Before Demo Day
- Every member must be able to **explain their own code** in Q&A.
- README lists all AI tools used (including Claude) per Rules §7.2.
