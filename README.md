<div align="center">

# ProcureMind AI

### Procurement Risk Intelligence Platform

**Predict supplier failures before they happen. Explain why. Decide what to do.**

`XGBoost` · `SHAP` · `Isolation Forest` · `K-Means` · `React` · `Node.js` · `PostgreSQL` · `OpenAI (RAG)`

</div>

---
<img width="1600" height="791" alt="image" src="https://github.com/user-attachments/assets/38474b25-9602-400b-8558-51fe17a69d6b" />
<img width="1600" height="773" alt="image" src="https://github.com/user-attachments/assets/65ec64ca-12c7-4b9c-90eb-519b8af20f55" />
<img width="1600" height="791" alt="image" src="https://github.com/user-attachments/assets/93691fbc-445e-4e8c-bed3-3c7504b4b472" />
<img width="1600" height="790" alt="image" src="https://github.com/user-attachments/assets/1eb4294b-3148-4b30-9f4c-6be84f1eaa46" />
<img width="1600" height="782" alt="image" src="https://github.com/user-attachments/assets/e4b8607a-cca5-4e25-bcad-fdcb1d84e5f0" />
<img width="1600" height="777" alt="image" src="https://github.com/user-attachments/assets/626a187b-b537-4cfa-8736-370b59e2e59d" />
<img width="1600" height="796" alt="image" src="https://github.com/user-attachments/assets/4d6e0f0a-5be1-4818-82d6-7e9e25e494eb" />
<img width="1600" height="775" alt="image" src="https://github.com/user-attachments/assets/a5ab8461-1c69-482d-8df6-473680196f5d" />
<img width="1600" height="787" alt="image" src="https://github.com/user-attachments/assets/04be3510-7ded-47c6-a99d-5a74d06ffef4" />
<img width="1600" height="783" alt="image" src="https://github.com/user-attachments/assets/db571661-ce5c-4022-a502-da05ed16ad98" />
<img width="1600" height="783" alt="image" src="https://github.com/user-attachments/assets/26310e8d-8159-4106-b602-96b368199251" />
<img width="1600" height="770" alt="image" src="https://github.com/user-attachments/assets/4071426b-e194-4611-a2ac-160c92573ac2" />
<img width="1600" height="777" alt="image" src="https://github.com/user-attachments/assets/2e4dcc2e-3833-4eea-8bb4-a6b0f2b0c14f" />
<img width="1600" height="780" alt="image" src="https://github.com/user-attachments/assets/9fffd37a-068b-4e28-af6e-e5a9ccd22e65" />

---
## Table of Contents

1. [Overview](#1-overview)
2. [The Problem](#2-the-problem)
3. [The Solution](#3-the-solution)
4. [Feature Matrix](#4-feature-matrix)
5. [System Architecture](#5-system-architecture)
6. [AI Components ("Agents")](#6-ai-components-agents)
7. [Machine Learning in Depth](#7-machine-learning-in-depth)
8. [Explainability (SHAP)](#8-explainability-shap)
9. [The Procurement Copilot (RAG Design)](#9-the-procurement-copilot-rag-design)
10. [Data Layer](#10-data-layer)
11. [Backend](#11-backend)
12. [Frontend](#12-frontend)
13. [Resilience and Graceful Degradation](#13-resilience-and-graceful-degradation)
14. [Project Structure](#14-project-structure)
15. [Tech Stack](#15-tech-stack)
16. [Getting Started](#16-getting-started)
17. [Configuration](#17-configuration)
18. [API Reference](#18-api-reference)
19. [Demo Accounts and Demo Data](#19-demo-accounts-and-demo-data)
20. [Model Results](#20-model-results)
21. [Design Decisions](#21-design-decisions)
22. [Known Limitations](#22-known-limitations)
23. [Roadmap](#23-roadmap)
24. [Author](#24-author)

---

## 1. Overview

ProcureMind AI is a full-stack decision-support system for procurement and supply-chain teams. It monitors a portfolio of **7,500 suppliers across 35 countries and 10 industries**, backed by **~360,000 monthly performance records (Jan 2021 – Dec 2024)**, and answers the questions executives actually ask:

- Which suppliers are becoming risky?
- Which suppliers need attention right now?
- Which suppliers are critical to operations (single-source, high dependency)?
- What happens if a supplier fails, a port closes, or a country is sanctioned?
- Which alternative suppliers should we use?
- What should the board know this week?

It is **not** "a model with a dashboard on top." Analytics, machine learning, explainability and an AI copilot work together, and every AI feature is wired to a real business action.

> **Core principle:** the system calculates risk; the LLM only explains it. The Copilot never invents a score. It receives numbers produced by the ML models and retrieved from PostgreSQL, and narrates them.

---

## 2. The Problem

Most procurement risk tooling is a static scorecard refreshed quarterly. By the time a supplier shows red, the disruption has already hit. Specific gaps:

| Gap | Consequence |
|---|---|
| Scores are lagging indicators | Failures are discovered, not predicted |
| Scores are opaque | Nobody trusts a number they cannot interrogate |
| No scenario modelling | "What if" questions are answered in spreadsheets, slowly |
| Geopolitics lives outside the tool | Sanctions and tariffs are tracked by hand |
| No path from insight to action | Analysts see risk but must research replacements manually |

## 3. The Solution

ProcureMind AI closes each gap:

| Gap | ProcureMind capability |
|---|---|
| Lagging scores | Two-stage early warning model that flags deterioration up to 90 days ahead |
| Opaque scores | Per-supplier SHAP explanations with contribution percentages |
| No scenarios | What-If Simulator re-scoring suppliers through the live model |
| Geopolitics outside the tool | Geopolitical event table linked to country risk and spend exposure |
| Insight-to-action gap | Ranked alternative suppliers with onboarding time and transition cost |
| Executive reporting | AI-drafted weekly summaries and risk briefs grounded in live data |

---

## 4. Feature Matrix

| # | Feature | What it does | Backed by |
|---|---|---|---|
| 1 | Executive Dashboard | KPI cards, spend at risk, risk distribution, portfolio trend, industry breakdown, top worsening suppliers | PostgreSQL view + cached aggregates |
| 2 | Supplier Intelligence | Filterable, sortable, paginated table of all suppliers (risk, industry, country, tier, single-source, strategic, text search) | LATERAL-join queries |
| 3 | Supplier Detail | Five tabs: Overview, Performance, Explainability, Alternatives, Dependencies | Multiple services |
| 4 | Risk Trend Analysis | Portfolio metrics over time with 3-month moving average, MoM change, segment comparison | `supplier_performance`, `supplier_clusters` |
| 5 | Explainability Panel | Global SHAP importance plus per-supplier driver breakdown | SHAP TreeExplainer |
| 6 | Country Risk Intelligence | Composite country risk, active geopolitical events, spend exposure, country history | `countries`, `geopolitical_events`, `country_risk_history` |
| 7 | Dependency Network Graph | Upstream/downstream supplier graph with critical-path edges | React Flow + `supplier_dependencies` |
| 8 | Alternative Supplier Recommendation | Top-5 ranked alternatives per at-risk supplier | Weighted multi-criteria engine |
| 9 | Early Warning Alerts | Deterioration probability, predicted timeframe, driver signals, acknowledge / resolve workflow | Isolation Forest + XGBoost |
| 10 | What-If Simulator | 7 scenarios (supplier failure, port closure, trade restriction, country risk spike, lead-time surge, currency shock, natural disaster) | Live inference |
| 11 | Executive Reports | AI-drafted Weekly Summary / Risk Brief / Supplier Audit, downloadable | OpenAI + DB context |
| 12 | Procurement Copilot | Conversational analyst with persisted history | Intent routing + RAG |
| 13 | Live Re-Score | Adjust a supplier's metrics with sliders and watch the model re-score with new SHAP drivers | `inference.py` |
| 14 | Resilience layer | Cached-score and templated fallbacks so demos never hard-fail | `fallback.js` |

**In progress:** CSV upload with automatic scoring (see [Roadmap](#23-roadmap)).

---

## 5. System Architecture

```
┌────────────────────────────────────────────────────────────────────────┐
│                          REACT FRONTEND                                │
│  Dashboard · Suppliers · Supplier Detail · Risk Trends · Explainability│
│  Alerts · Simulator · Live Re-Score · Copilot · Country Risk · Reports │
│       Axios (JWT interceptor) · Recharts · React Flow · Router v6      │
└──────────────────────────────┬─────────────────────────────────────────┘
                               │  REST / JSON  (JWT Bearer)
┌──────────────────────────────▼─────────────────────────────────────────┐
│                     NODE.JS / EXPRESS API                              │
│  helmet · cors · rate-limit · morgan · centralized error handler       │
│                                                                        │
│  routes ──► services ──► PostgreSQL pool (parameterized SQL)           │
│                 │                                                      │
│                 ├── dashboard.service  (aggregates + LRU cache)        │
│                 ├── supplier.service   (queries, SHAP parsing, context)│
│                 ├── copilot.service    (intent → context → LLM)        │
│                 ├── ml.service ────────► child_process.spawn           │
│                 └── fallback middleware (cached / templated responses) │
└───────────────┬──────────────────────────────────┬─────────────────────┘
                │                                  │
┌───────────────▼───────────────┐   ┌──────────────▼─────────────────────┐
│          POSTGRESQL           │   │          PYTHON ML LAYER           │
│ 16 tables · 2 views           │   │ inference.py (spawned per call)    │
│ JSONB SHAP values             │   │  ├─ score_supplier                 │
│ GIN / trigram indexes         │   │  ├─ early_warning                  │
│ pre-scored risk tables        │   │  ├─ simulate                       │
└───────────────────────────────┘   │  └─ health_check                   │
                                    │ .pkl models + feature_columns.json │
                                    └────────────────────────────────────┘
                                                 ▲
                              Trained offline in Google Colab
                              (phase1_ml_pipeline.py, 15 cells)
```

**Two scoring paths, by design**

| Path | When | Latency profile |
|---|---|---|
| **Batch** | Whole portfolio scored once in the notebook (Cell 13); results written to `supplier_risk_scores` | Dashboards read pre-computed rows, so they are fast |
| **On-demand** | `POST /api/risk/score`, `/api/risk/live-rescore`, `/api/simulations` spawn `inference.py` | Roughly one process spawn per call |

This is the standard production pattern: score in bulk on a schedule, serve from storage, and re-score live only where freshness matters.

**Why `child_process` instead of a Flask microservice?** No second server to run, no port or health-check management, and deployment is "Python plus model files." The trade-off is process-spawn overhead per call; a persistent worker would be the next step at scale (see Roadmap).

---

## 6. AI Components ("Agents")

ProcureMind is organised into specialised AI components, each with a single responsibility and a clear input/output contract. They are orchestrated by deterministic Node.js code rather than by an autonomous planner, which is intentional: for risk decisions, predictability and auditability beat open-ended autonomy.

| Component | Role | Input | Output | Technique |
|---|---|---|---|---|
| **Risk Scoring Agent** | Classify supplier risk and estimate failure likelihood | Supplier metadata + latest performance + rolling features | Risk category, 0–1 risk score, 30d / 90d failure probability, SHAP drivers | XGBoost multiclass + Platt calibration |
| **Early Warning Agent** | Detect suppliers about to deteriorate | Trend slopes, MoM deltas, stress counters, anomaly score | Deterioration probability, signal type, timeframe, top signals | Isolation Forest + XGBoost binary |
| **Segmentation Agent** | Group suppliers into business segments | Supplier-level aggregates | Cluster ID + business label | K-Means, K chosen by silhouette |
| **Recommendation Agent** | Find replacement suppliers | Source supplier profile + candidate pool | Ranked alternatives with reasoning, onboarding weeks, transition cost | Cosine similarity + risk advantage + regional bonus |
| **Simulation Agent** | Model disruption impact | Scenario type + affected suppliers/countries | Per-supplier risk deltas, escalations to Critical, spend at risk | Feature perturbation + live re-scoring |
| **Geopolitical Impact Module** | Link macro events to portfolio exposure | `geopolitical_events` + country mapping | Affected supplier count, spend exposure, risk delta | SQL joins on affected-country arrays |
| **Procurement Copilot** | Explain and operationalise insights | User question + conversation history | Grounded natural-language answer | Intent routing + retrieval + LLM |
| **Executive Report Agent** | Draft leadership briefs | Portfolio KPIs, critical suppliers, geo events | Weekly Summary / Risk Brief / Audit | Prompted LLM over assembled data |

**How they collaborate:** the Risk Scoring Agent's outputs (scores and SHAP) are stored in PostgreSQL; the Early Warning, Recommendation and Segmentation agents write their own tables; the Copilot and Report agents *read* all of that as context. The LLM sits at the end of the chain, never the start.

---

## 7. Machine Learning in Depth

### 7.1 Synthetic data (and why it is realistic)

There is no public enterprise procurement dataset, so `generate_data.py` produces one with causal structure rather than independent noise:

- **7,500 suppliers**, tiered 15% Tier1 / 35% Tier2 / 50% Tier3; industry-weighted country affinity (e.g. electronics skew to CN/TW/KR, textiles to CN/BD/IN)
- **48 months** of performance per supplier (~360,000 rows)
- **Pareto-distributed spend** (a minority of suppliers carry most spend)
- **9 lifecycle archetypes** assigned per supplier before generation, so models find signal: StableGood, StableMediocre, GradualDeterioration, GradualImprovement, ShockRecovery, ShockNoRecovery, HighVariability, CriticalCollapse, SeasonalStressed
- **Seasonality:** Q4 peak-season delay stress, monsoon effects for South/Southeast Asia, Chinese New Year disruption
- **Correlations:** delay and defect rates co-move through capacity stress; country risk inflates baseline delay; strategic / single-source suppliers have higher dependency scores
- **8 baked-in geopolitical events** (US–China tariffs, Russia–Ukraine, Suez blockage, semiconductor shortage, Pakistan currency crisis, EU CBAM, Bangladesh factory crisis, Red Sea disruption)

### 7.2 Features (36)

| Group | Examples |
|---|---|
| Point-in-time operations | delay rate, defect rate, quality, compliance, capacity utilisation, invoice accuracy, lead-time variance, response time |
| Rolling windows | 3-month and 6-month means, 3-month standard deviation (delay, defect, quality, composite, capacity) |
| Trend slopes | 6-period linear-regression slope for delay, defect, composite performance |
| Change detection | consecutive high-delay months, month-over-month deltas |
| Supplier characteristics | country risk, tier, industry, dependency score, single-source / strategic flags, supplier age, spend percentile |
| Temporal | cyclical month encoding (sin / cos), year |

### 7.3 Risk label

A four-class label (Low / Medium / High / Critical) derived from a **multi-factor rule** over delay rate, defect rate, country risk and composite performance (e.g. Critical if delay > 35%, or defect > 15%, or country risk > 0.7 with delay > 20%, or composite < 0.35). Because the label is rule-derived from synthetic data, model metrics measure how well XGBoost recovers a structured risk function, not real-world predictive accuracy. See [Known Limitations](#22-known-limitations).

### 7.4 Split strategy

**Temporal split**, not random:

| Set | Period |
|---|---|
| Train | Jan 2021 – Dec 2023 |
| Validation | Jan – Jun 2024 |
| Test | Jul – Dec 2024 |

A random split would let a supplier's future months leak into training. The scaler is fit on the training set only.

### 7.5 Model 1: Risk Prediction

- XGBoost `multi:softprob`, 500 trees max with early stopping on the validation set
- Class-weighted samples (Low 1.0, Medium 1.5, High 2.5, Critical 4.0) so rare Critical cases are not ignored
- **Platt-scaling calibration** (`CalibratedClassifierCV`, sigmoid, prefit on validation) so that probabilities behave like probabilities
- Continuous risk score = weighted sum of class probabilities (0.10 / 0.35 / 0.65 / 0.90)
- `failure_probability_30d` = P(High) + P(Critical); the 90-day figure is a scaled heuristic (documented as such)

### 7.6 Model 2: Early Warning (two-stage)

1. **Stage 1: Isolation Forest** (200 trees, 8% contamination) over 8 shock-sensitive features. Catches sudden anomalies.
2. **Stage 2: XGBoost binary classifier** predicting "will risk category increase within the next 3 months", with labels built by shifting each supplier's risk series forward. Catches gradual drift.

An alert fires when deterioration probability ≥ 0.60 or anomaly score ≥ 0.75.

### 7.7 Model 3: Segmentation

K-Means on supplier-level aggregates (mean delay/defect/quality, volatility, trend, capacity, compliance, tier, dependency, spend percentile, country risk, single-source). K is selected over 3–10 by **silhouette score**; business labels (e.g. "Critical Single Source", "Strategic Reliable", "Watch List") are assigned afterwards from centroid characteristics.

### 7.8 Model 4: Recommendation Engine

Hard filters (same industry, not self, tier not downgraded), then a weighted score:

```
score = 0.60 × cosine_similarity(feature vectors)
      + 0.25 × risk_advantage   (how much lower the candidate's risk is)
      + 0.15 × regional_diversification_bonus
```

Output per recommendation includes match flags, estimated onboarding weeks and a human-readable reason.

---

## 8. Explainability (SHAP)

- `shap.TreeExplainer` on the **base** XGBoost model (the calibrated wrapper is not tree-accessible)
- For each supplier, the SHAP vector for the **predicted class** is stored as JSONB in `supplier_risk_scores.shap_values`
- The API sorts by absolute value and returns **contribution percentages** (share of total absolute SHAP among the top 10) plus direction (`risk_increasing` / `risk_decreasing`)
- A text explanation is generated from the top drivers
- Global importance (mean |SHAP| over a 5,000-row test sample) is saved to `shap_global_importance.json` and powers the Explainability page

The Copilot receives the top five drivers as context, so any driver it cites traces to the model.

---

## 9. The Procurement Copilot (RAG Design)

```
User question
   │
   ▼
Intent detection (regex)  ──►  supplier_specific │ executive_summary │ early_warning
   │                           country_risk │ simulation │ recommendation │ general
   ▼
Entity extraction  (SUP-00123 code │ UUID │ "quoted supplier name")
   ▼
Context assembly from PostgreSQL
   ├─ supplier: profile, risk, 30/90d probability, SHAP top-5, last 3 months, events, alternatives
   ├─ portfolio: KPIs, spend at risk, top worsening
   └─ alerts: top-10 open early-warning signals
   ▼
System prompt = role + hard rules + "--- CURRENT DATA CONTEXT ---" block
   ▼
LLM (temperature 0.3, last 10 messages of history)
   ▼
Reply persisted to ai_messages
```

**Guardrails in the prompt:** never compute or estimate risk; cite numbers from context; say so when data is missing; stay within procurement; do not reveal internals. Low temperature favours consistency over creativity.

---

## 10. Data Layer

### 10.1 Tables (16)

| Table | Purpose |
|---|---|
| `countries` | Reference risk indicators per country (political stability, logistics, corruption, FX volatility, sanctions / tariff flags) |
| `suppliers` | Master registry: tier, industry, spend, contract, single-source / strategic flags, dependency score |
| `supplier_performance` | Monthly metrics per supplier (largest table, ~360K rows) |
| `supplier_risk_scores` | ML output: score, category, 30/90d probability, SHAP JSONB, explanation, trend |
| `risk_events` | Discrete incidents (recalls, delivery failures, disruptions) |
| `geopolitical_events` | Tariffs, sanctions, conflicts with affected-country arrays and risk deltas |
| `early_warning_signals` | Alert lifecycle: Open → Acknowledged → Resolved |
| `supplier_clusters` | Segmentation output |
| `alternative_supplier_recommendations` | Ranked alternatives with scores and transition estimates |
| `simulations` | Persisted what-if runs (parameters + results as JSONB) |
| `supplier_dependencies` | Graph edges for the dependency network |
| `country_risk_history` | Quarterly country risk time series |
| `users` | Accounts with roles (Admin / Executive / Analyst / Viewer) |
| `ai_conversations`, `ai_messages` | Copilot history |
| `executive_reports` | Generated reports |

### 10.2 Views and indexes

- `v_supplier_current_risk`: latest score per supplier (`DISTINCT ON`)
- `v_executive_summary`: dashboard KPI aggregates
- GIN index on SHAP JSONB, trigram index on supplier names, partial indexes on open alerts and unresolved events, composite indexes on `(supplier_id, period_year, period_month)` and `(supplier_id, scoring_date DESC)`

---

## 11. Backend

**Architecture:** routes → services → database. No raw SQL in route handlers for core domains, and every query is parameterised. Sort columns are whitelisted to prevent injection.

| Concern | Implementation |
|---|---|
| Auth | JWT, bcrypt password hashes, role-based `authorize()` middleware |
| Hardening | `helmet`, CORS locked to the frontend origin, global + stricter auth rate limits |
| Performance | `node-cache` TTL cache for dashboard aggregates; connection pooling |
| Errors | Centralised handler with Postgres error-code mapping (`23505`, `23503`, `22P02`, `42P01`) and a `createError(status, msg)` helper |
| ML bridge | `ml.service.js` spawns `inference.py` with a 30 s timeout and JSON-over-stdout contract |
| Resilience | `fallback.js` (see below) |

**`inference.py` modes:** `score_supplier`, `early_warning`, `simulate`, `health_check`.

---

## 12. Frontend

- **React 18**, React Router v6 with protected routes, Context + `useReducer` for auth
- **Custom hooks** (`useDashboard`, `useSuppliers`, `useSupplierDetail`, `useAlerts`) keep data-fetching out of components
- **Recharts** for trends, bars, pies; **React Flow** for the dependency graph
- **Design system:** dark "command-center" theme built from CSS variables. Colour has one job each: red is reserved for Critical, the accent blue is for data and interaction. Typography pairs DM Sans (display) with Inter (body) and JetBrains Mono (figures)
- **Signature component:** the SVG arc **Risk Gauge**, reused across detail, explainability and live re-score views
- **States:** skeleton loaders, empty states and toast feedback throughout

**Pages:** Login · Executive Dashboard · Supplier Intelligence · Supplier Detail (5 tabs) · Risk Trends · Early Warnings · What-If Simulator · Live Re-Score · AI Copilot · Executive Reports · Country Risk · Explainability

---

## 13. Resilience and Graceful Degradation

`backend/src/middleware/fallback.js` wraps the three fragile dependencies:

| Failure | Behaviour |
|---|---|
| `inference.py` slow or down (scoring) | Returns the last stored score and SHAP from PostgreSQL, flagged `_fallback: true` |
| Simulation inference fails | Returns scenario-severity estimates, flagged as estimates |
| OpenAI unavailable (Copilot) | Returns pre-written, intent-matched responses |
| OpenAI unavailable (Reports) | Returns a structured template populated with live KPIs |

Fallback responses carry a flag so the UI and logs can distinguish them from live results.

---

## 14. Project Structure

```
procuremind/
├── README.md
├── DEMO.md
├── scripts/
│   ├── verify_stack.sh            pre-demo health check
│   ├── start_all.sh / stop_all.sh start / stop backend + frontend
│   ├── test_power_features.js     integration tests for the headline features
│   ├── seed_demo_scenario.py      curated demo narrative
│   └── seed_hero_supplier.py      single focal "hero" supplier
├── database/
│   ├── schema/001_create_schema.sql
│   └── seeds/
│       ├── 002_import_data.sql
│       └── 003_import_ml_outputs.sql
├── ml/
│   ├── data_generation/           generate_data.py + requirements.txt
│   ├── notebooks/                 phase1_ml_pipeline.py (Colab, 15 cells)
│   └── inference/                 inference.py
├── backend/
│   ├── package.json
│   ├── .env.example
│   ├── config/db.js
│   ├── ml_models/                 inference.py + *.pkl + *.json
│   └── src/
│       ├── server.js
│       ├── middleware/            auth.js · errorHandler.js · fallback.js
│       ├── routes/                auth · supplier · dashboard · risk · simulation
│       │                          copilot · alert · report · geo
│       └── services/              ml · supplier · dashboard · copilot
└── frontend/
    ├── package.json
    └── src/
        ├── App.js · index.js · index.css
        ├── utils/api.js           Axios + JWT interceptor
        ├── context/AuthContext.jsx
        ├── hooks/index.js
        ├── components/
        │   ├── common/index.jsx   RiskBadge, RiskGauge, SHAPPanel, ...
        │   └── layout/Layout.jsx
        └── pages/                 one file per page
```

---

## 15. Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, React Router 6, Recharts, React Flow, Axios, react-hot-toast, lucide-react |
| Backend | Node.js 18+, Express 4, pg, jsonwebtoken, bcrypt, helmet, cors, express-rate-limit, morgan, node-cache |
| Database | PostgreSQL 14+ (JSONB, LATERAL joins, GIN / trigram indexes, views) |
| ML | Python 3.9+, XGBoost, scikit-learn, SHAP, pandas, NumPy, joblib |
| AI | OpenAI Chat Completions (default `gpt-4o-mini`) |
| Tooling | Google Colab, pgAdmin 4, Git / GitHub |

---

## 16. Getting Started

### Prerequisites

Node.js 18+, Python 3.9+, PostgreSQL 14+ (pgAdmin 4 is fine), and optionally an OpenAI API key (the app degrades gracefully without one).

```bash
pip install xgboost shap scikit-learn pandas numpy joblib psycopg2-binary scipy faker tqdm
```

### Step 1: Database

Create a database named `procuremind`, then:

```bash
psql -U postgres -d procuremind -f database/schema/001_create_schema.sql
```

### Step 2: Generate and load synthetic data

```bash
cd ml/data_generation
pip install -r requirements.txt
python generate_data.py --db-push --host localhost --db procuremind --user postgres --password YOUR_PW
```

### Step 3: Train the models (Google Colab)

1. Upload `supplier_performance.csv` and `suppliers.csv` from `ml/data_generation/output/`
2. Run `ml/notebooks/phase1_ml_pipeline.py` cell by cell
3. Download the `ml_outputs/` folder
4. Copy every `.pkl` and `.json` file, plus `ml/inference/inference.py`, into `backend/ml_models/`

### Step 4: Import ML outputs

Edit the absolute paths in `database/seeds/003_import_ml_outputs.sql`, then run it.

### Step 5: Configure and install the backend

```bash
cd backend
cp .env.example .env      # set DB_PASSWORD, JWT_SECRET, OPENAI_API_KEY
npm install
```

### Step 6: Set demo passwords (and optional demo data)

```bash
python scripts/seed_demo_scenario.py --host localhost --db procuremind --user postgres --password YOUR_PW
python scripts/seed_hero_supplier.py  --host localhost --db procuremind --user postgres --password YOUR_PW
```

### Step 7: Run

```bash
bash scripts/start_all.sh
# or manually:
cd backend  && npm run dev
cd frontend && npm install && npm start
```

### Step 8: Verify

```bash
bash scripts/verify_stack.sh
node scripts/test_power_features.js
```

Open the frontend (default `http://localhost:3000`; React will offer another port if 3000 is busy) and sign in with a [demo account](#19-demo-accounts-and-demo-data).

---

## 17. Configuration

| Variable | Purpose | Default |
|---|---|---|
| `PORT` | API port | `5000` |
| `DB_HOST` / `DB_PORT` / `DB_NAME` / `DB_USER` / `DB_PASSWORD` | PostgreSQL connection | localhost / 5432 / procuremind / postgres / (required) |
| `JWT_SECRET` | Token signing key (32+ chars) | (required) |
| `JWT_EXPIRES_IN` | Token lifetime | `24h` |
| `OPENAI_API_KEY` | Copilot and reports | optional, fallbacks used if absent |
| `OPENAI_MODEL` | Chat model | `gpt-4o-mini` |
| `ML_MODELS_DIR` | Directory holding `inference.py` and models | `./ml_models` |
| `PYTHON_CMD` | Python executable | `python` (use `python3` on macOS/Linux if needed) |
| `CACHE_DASHBOARD_TTL` | Dashboard cache seconds | `60` |
| `RATE_LIMIT_MAX_REQUESTS` | Requests per 15 min per IP | `200` |
| `FRONTEND_URL` | Allowed CORS origin; must match the port the frontend actually runs on | `http://localhost:3000` |

---

## 18. API Reference

All routes except `/health` and `POST /api/auth/login` require `Authorization: Bearer <token>`.

**Auth**: `POST /api/auth/login` · `GET /api/auth/me`

**Suppliers**
`GET /api/suppliers` (filters: `page, limit, sortBy, sortOrder, riskCategory, industry, countryCode, tier, search, isStrategic, isSingleSource`) · `GET /api/suppliers/:id` · `/:id/history` · `/:id/risk-history` · `/:id/events` · `/:id/dependencies` · `/:id/alternatives` · `/:id/shap`

**Dashboard**: `GET /api/dashboard/summary` · `/trend` · `/country-risk` · `/clusters` · `/shap-global`

**Risk**: `GET /api/risk/critical` · `/high` · `POST /api/risk/score` · `POST /api/risk/live-rescore`

**Simulations**: `POST /api/simulations` · `GET /api/simulations` · `/:id` · `/meta/presets`

**Copilot**: `POST /api/copilot/chat` · `GET /api/copilot/conversations` · `/:id`

**Alerts**: `GET /api/alerts?status=Open|Acknowledged|Resolved` · `PATCH /api/alerts/:id/acknowledge` · `/:id/resolve`

**Reports**: `POST /api/reports/generate` · `GET /api/reports` · `/:id`

**Geo**: `GET /api/geo/events` · `/country/:code`

**Example: run a simulation**

```bash
curl -X POST http://localhost:5000/api/simulations \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"type":"SupplierFailure","affected_country_codes":["CN"]}'
```

---

## 19. Demo Accounts and Demo Data

| Email | Role | Password |
|---|---|---|
| `analyst@procuremind.ai` | Analyst | `ProcureMind2024!` |
| `executive@procuremind.ai` | Executive | `ProcureMind2024!` |
| `admin@procuremind.ai` | Admin | `ProcureMind2024!` |
| `viewer@procuremind.ai` | Viewer | `ProcureMind2024!` |

These are demo-only credentials; change them for any non-local use.

**Demo seeding is curation, not fabrication of the pipeline.** `seed_demo_scenario.py` and `seed_hero_supplier.py` update or insert specific rows in the same tables the models populate, so a demo has a clear narrative (a Russia/Ukraine crisis cluster, a Taiwan single-source semiconductor supplier, a recovering Bangladesh supplier, early-warning candidates, and one "hero" supplier). Some of those seeded risk values are set directly rather than produced by the model; if you present them, say so.

---

## 20. Model Results

Replace the placeholders with the output of **Cell 15** of `phase1_ml_pipeline.py` after you train.

| Model | Metric | Result |
|---|---|---|
| Risk Prediction (test, Jul–Dec 2024) | Accuracy / F1 macro / ROC-AUC (OvR) | _fill in_ |
| Early Warning | AUC / F1 | _fill in_ |
| Segmentation | Best K / silhouette | _fill in_ |
| Dashboard summary latency (cached / uncached) | ms | _measure and fill in_ |

Please report your own measured numbers rather than expected ranges.

---

## 21. Design Decisions

| Decision | Why |
|---|---|
| XGBoost over a neural network | Tabular data with feature interactions; exact, fast TreeExplainer SHAP |
| Platt calibration | Gradient-boosted probabilities rank well but are poorly calibrated; calibration makes the failure-probability figures meaningful |
| Temporal split | Prevents future leakage in time-series data |
| Two-stage early warning | Isolation Forest for sudden shocks, a trend classifier for gradual drift |
| SHAP stored per supplier | The API serves explanations without recomputation |
| Batch + on-demand scoring | Fast dashboards, live answers where freshness matters |
| `child_process` over a microservice | Simpler to run and demo; swap later without changing route contracts |
| LLM as narrator, not calculator | Eliminates hallucinated metrics in a risk-critical domain |
| Deterministic orchestration | Predictable, auditable behaviour over open-ended autonomy |

---

## 22. Known Limitations

Stated plainly, because they matter more than the features:

1. **Synthetic data.** The pipeline is real; the records are generated. Model scores reflect recovery of a rule-derived label, not real-world forecasting skill. Real data would need a real outcome label.
2. **90-day failure probability** is a scaled heuristic of the 30-day figure, not a separately trained model.
3. **Static batch scores.** The portfolio table updates only when the batch scoring cell is re-run; live re-scoring covers individual suppliers or scenarios.
4. **Simulation inputs.** Scenarios perturb point-in-time features. Rolling and trend features are not recomputed, and a few preset modifiers (`lead_time_variance_add`, `price_variance_pct_add`) do not map to model inputs.
5. **Copilot routing is regex-based.** The `simulation` and `recommendation` intents currently fall back to portfolio context rather than retrieving simulation or alternative data.
6. **Process-spawn latency.** Each on-demand score loads models in a fresh Python process.
7. **No automated test suite** beyond the integration scripts.
8. **Seeded demo values** are curated for narrative (see section 19).

---

## 23. Roadmap

- **CSV ingestion and auto-scoring (in progress):** upload suppliers and monthly performance, bulk insert, score through the existing inference bridge, persist to `supplier_risk_scores` with progress streaming
- Persistent Python worker (or FastAPI service) to remove per-call model load
- Scheduled batch re-scoring when new performance rows arrive
- Proper retrieval for simulation and alternative-supplier Copilot intents; tool-calling instead of regex routing
- Streaming Copilot and report responses
- Trained 90-day horizon model; backtesting on real outcome data
- Test suite (API contract + model regression) and CI
- Dockerised deployment

---

## 24. Author

**Built by Sarim Kazmi** — final-year AI & Data Science Engineering student, building full-stack AI/ML systems.

Feedback and issues are welcome.
