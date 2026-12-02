# ProcureMind AI: Demo Guide

A complete guide to running, narrating and recovering a live demo. Two versions are provided: a **5-minute full walkthrough** and a **3-minute fast cut**. Figures shown as `[X]` come from your own database on the day; read them off the screen rather than memorising them.

---

## 1. What the demo must prove

| Claim | Where it is proven |
|---|---|
| The ML is real, not a static table | Live Re-Score, What-If Simulator |
| Every score is explainable | SHAP drill-down |
| It predicts, not just reports | Early Warning alerts |
| It leads to action | Alternatives tab, Copilot |
| The AI does not hallucinate | Copilot grounded in database context |

---

## 2. Pre-flight checklist (30 minutes before)

```bash
bash scripts/stop_all.sh
python scripts/seed_demo_scenario.py --host localhost --db procuremind --user postgres --password YOUR_PW
python scripts/seed_hero_supplier.py  --host localhost --db procuremind --user postgres --password YOUR_PW
bash scripts/start_all.sh
bash scripts/verify_stack.sh
node scripts/test_power_features.js
```

Then:

- [ ] Browser zoom set so the layout shows a 4-column KPI row (zoom out with Ctrl/Cmd and `-` if sharing at 1280×720)
- [ ] Logged in as `analyst@procuremind.ai`
- [ ] Open these tabs in advance: Dashboard · the **hero supplier** detail page (Explainability tab) · `/alerts` · `/live-rescore`
- [ ] DevTools console checked once for red errors on every page
- [ ] One full click-through rehearsed end to end
- [ ] OpenAI key valid, or you are comfortable presenting the fallback responses

**Hero supplier:** NexChip Taiwan Electronics Ltd (`SUP-HERO1`), a Tier-1, single-source semiconductor supplier in Taiwan with deteriorating performance, a stored SHAP explanation, an open early-warning alert and recommended alternatives. The seed script prints its URL.

---

## 3. The 5-minute walkthrough

### 0:00 – 0:20 · Opening

> "Procurement teams find out a supplier has failed after it fails. ProcureMind AI predicts it first, explains why, and tells you what to do. It monitors 7,500 suppliers across 35 countries, and I'll show you four things: the risk picture, the reason behind a score, a forecast, and an action."

### 0:20 – 1:15 · Executive Dashboard

**Screen:** `/dashboard`

- Point to the KPI row: critical suppliers, high-risk suppliers, **Spend at Risk**, portfolio risk score.
  > "This is the number leadership cares about: `[X]` million in annual spend sitting with Critical or High suppliers."
- Point to the portfolio trend chart and risk distribution.
- Point to **Top Worsening**.
  > "The model tracks direction, not just level. These suppliers are getting worse month over month."
- Click the hero supplier from Top Worsening (or switch to the pre-opened tab).

### 1:15 – 2:30 · Explainability (the "why")

**Screen:** hero supplier → **Overview** then **Explainability** tab

- Overview: the Risk Gauge, failure probability (30d / 90d), model confidence.
  > "Critical, and the model puts the 30-day failure probability at `[X]%`."
- Explainability tab: the SHAP bars.
  > "These are SHAP values from the XGBoost model. Each bar is a feature's share of this supplier's risk. Red pushes risk up, green pulls it down. Here, `[top driver, e.g. consecutive high-delay months]` is the biggest contributor, which means this is sustained deterioration, not a bad month."
- Point to the green bars.
  > "Quality is still holding, which is why this is not worse yet."
- Click **Alternatives**.
  > "Every risk view ends in an action. The recommendation engine ranks replacements on similarity, risk advantage and regional diversification, with an estimated onboarding time and transition cost."
- (Optional, 10 s) **Dependencies** tab: the React Flow graph of upstream and downstream suppliers.

### 2:30 – 3:10 · Early Warning

**Screen:** `/alerts`

> "This is the forecast. A normal dashboard shows green for a supplier who is about to turn. Our two-stage model, an Isolation Forest for sudden anomalies plus an XGBoost trend classifier, flags `[X]%` probability of deterioration within `[N]` days."

- Point to the signal chips (primary / secondary drivers).
- Click **Acknowledge** on one alert.
  > "Alerts have a lifecycle: open, acknowledged, resolved, with a timestamp for audit."

### 3:10 – 4:10 · Proof the model is live (Live Re-Score) and scenario modelling

**Screen:** `/live-rescore`

> "A fair question is whether these numbers are just stored. Let me change the inputs myself."

- Pick a Medium-risk supplier. Drag **Delay Rate** and **Capacity Utilization** up. Click **Re-Score with Live Model**.
- Show the two gauges (before / after), the point delta, any category change, and the **re-ranked SHAP drivers**.
  > "That ran through the model just now. Delay rate moved to the top of the drivers."

**Screen:** `/simulator` (if time permits)

- Select **Supplier Failure** + **China (CN)**, click Run.
  > "Same idea at portfolio scale: `[X]` suppliers analysed, `[Y]` pushed to Critical, `[Z]` million more in spend at risk."

### 4:10 – 4:50 · Copilot

**Screen:** `/copilot`

Ask: *"Which single-source suppliers need immediate attention right now?"*

> "The AI does not calculate risk. The ML models do. The Copilot detects intent, pulls the live scores, SHAP drivers and alerts from PostgreSQL, and injects them into the prompt. It explains numbers it was given. That is why it does not invent metrics."

### 4:50 – 5:00 · Close

> "Calibrated XGBoost with SHAP, a two-stage early warning model, clustering, a recommendation engine, live simulation, and a grounded copilot, on 7,500 suppliers and about 360,000 performance records, built end to end from schema to UI."

---

## 4. The 3-minute fast cut

| Time | Screen | Beat |
|---|---|---|
| 0:00–0:20 | Dashboard | Spend at Risk, Top Worsening |
| 0:20–1:20 | Hero supplier → Explainability | SHAP drivers + Alternatives |
| 1:20–1:50 | Alerts | Early-warning probability |
| 1:50–2:30 | Live Re-Score | Drag sliders, show re-score and new SHAP |
| 2:30–3:00 | Copilot | One grounded question, then the close |

---

## 5. Talking points by theme

**On data honesty (say this before you are asked)**
> "The data is synthetic, because no public enterprise procurement dataset exists. I generated it with causal structure: lifecycle archetypes, seasonality, country-industry effects, and baked-in geopolitical shocks. The pipeline (schema, training, API, UI) is real and would run unchanged on real data. The labels are rule-derived, so I treat the metrics as validating the pipeline, not as real-world forecasting skill."

**On the temporal split**
> "Train 2021–2023, validate H1 2024, test H2 2024. A random split would leak future months into training."

**On calibration**
> "Boosted-tree probabilities rank well but are badly calibrated, so I Platt-scale them so the failure percentages are meaningful."

**On the architecture**
> "Dashboards read pre-scored rows for speed; live re-scoring and simulation spawn the Python inference script on demand. No separate microservice."

**On the Copilot**
> "Retrieval first, generation second. The system prompt forbids computing risk; the numbers come from the database."

---

## 6. Likely questions and answers

| Question | Answer |
|---|---|
| How accurate is it? | Quote your measured Cell 15 numbers, then add: "on synthetic, rule-labelled data, so it validates the pipeline rather than real-world accuracy." |
| Why XGBoost, not deep learning? | Tabular data with strong interactions; exact and fast TreeExplainer SHAP; trains in minutes on CPU. |
| Is the data real? | No, synthetic by design, with realistic structure; the pipeline is real. |
| Are the seeded suppliers real model outputs? | "The demo seeding curates a narrative. Some scores for the hero and crisis suppliers are set directly so the story is clear; the rest of the portfolio is model output." |
| How does it score a new supplier? | `/api/risk/score` and Live Re-Score call `inference.py` with the supplier's features; the batch table is refreshed by re-running the scoring cell. |
| Are these autonomous agents? | "They are specialised AI components with agent-style roles, orchestrated deterministically. I chose predictability over autonomy for risk decisions." |
| Can I upload my own data? | "CSV ingestion with automatic scoring is the next feature; the inference bridge it needs already exists." (Only say it is built once it is.) |
| What would you add next? | Persistent inference worker, scheduled re-scoring, tool-calling Copilot, a trained 90-day model, tests and CI. |
| How does it scale? | Batch scoring plus cached aggregates today; a persistent worker or service and scheduled jobs next. |

---

## 7. If something breaks

| Symptom | Recovery |
|---|---|
| Backend will not start | `cd backend && node src/server.js` and read the first error (usually `.env` or DB password) |
| Database connection error | pgAdmin → right-click the server → Connect; restart the backend |
| ML inference fails | Fallback middleware serves the last stored score; say "showing the cached score" and move on |
| OpenAI error | Fallback responses are served automatically; present them normally |
| Page shows blank or crashes | Switch to the pre-opened tab for that page; keep talking |
| Frontend will not compile | `cd frontend && rm -rf node_modules && npm install && npm start` |
| CORS error after port change | Set `FRONTEND_URL` in `backend/.env` to the real frontend port and restart |
| Login fails | Re-run `seed_demo_scenario.py` to reset demo passwords |

**Rule of thumb:** never leave dead air. If a page is slow, narrate what is happening ("this is spawning the inference process") or switch tabs.

---

## 8. Recording tips

- 1920×1080, browser zoom 90–100%, bookmarks bar hidden, notifications off
- Rehearse the exact click path; record in one take per segment
- Keep the cursor still while speaking about a chart
- Capture the Live Re-Score segment cleanly; it is the strongest 30 seconds of the demo
