# ProcureMind AI — Enterprise Procurement Risk Intelligence Platform

**ProcureMind AI** is a full-stack enterprise supply chain risk intelligence and resilience platform. It combines a 4-model Python machine learning pipeline (XGBoost, Isolation Forest, K-Means, and a multi-criteria recommendation engine) with a Node.js/PostgreSQL backend, a grounded OpenAI Procurement Copilot, and a 13-page React analytics dashboard.

> **Core Architectural Principle:** *The AI never calculates risk. The ML pipeline and database calculate risk; the AI Copilot explains, narrates, and recommends—grounded strictly in real model outputs, SHAP drivers, and live database metrics.*

---

## System Architecture

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                        FRONTEND (React 18 + CRA)                             │
│  13 Interactive Views · Recharts · ReactFlow · Lucide Icons · Axios Proxy    │
└──────────────────────────────────────┬───────────────────────────────────────┘
                                       │ REST API (JWT + Rate Limited)
┌──────────────────────────────────────▼───────────────────────────────────────┐
│                     BACKEND (Node.js + Express.js)                           │
│  9 Route Modules · Node-Cache · Multer CSV Ingestion · Fallback Estimators   │
├───────────────────────────┬──────────────────────────┬───────────────────────┤
│   PostgreSQL (16 Tables)  │   Python ML Engine       │  OpenAI Copilot       │
│  • Suppliers & Logs       │  • inference.py          │  • gpt-4o-mini        │
│  • Risk Scores & SHAP     │  • XGBoost + Platt Cal.  │  • Intent Detection   │
│  • Clusters & Alerts      │  • Isolation Forest      │  • Context Assemblers │
│  • Simulations & Reports  │  • K-Means + Recommender │  • Executive Reports  │
└───────────────────────────┴──────────────────────────┴───────────────────────┘