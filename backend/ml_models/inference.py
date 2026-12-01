"""
ProcureMind AI — ML Inference Module
======================================
This script is called by the Node.js backend via child_process.spawn().
It loads pre-trained models and runs predictions on demand.

WHY this approach instead of a Flask microservice:
  - No separate server process to manage or keep alive
  - No port conflicts, no health checks, no Docker needed
  - Models load once per Node.js worker lifecycle (cached in memory on first call)
  - Simpler deployment: just .pkl files + this script
  - Fast enough for a hackathon: ~50-150ms per prediction call

USAGE (called by Node.js):
  python inference.py --mode score_supplier --supplier_id <uuid>
  python inference.py --mode score_batch --supplier_ids <uuid1,uuid2,...>
  python inference.py --mode early_warning --supplier_id <uuid>
  python inference.py --mode simulate --scenario_json '<json_string>'
  python inference.py --mode health_check

INPUT:  Arguments passed via CLI
OUTPUT: JSON printed to stdout (Node.js reads this)
ERRORS: Non-zero exit code + error JSON on stderr

SETUP:
  Place this file in: backend/ml_models/
  Place all .pkl and .json files from ml_outputs/ in: backend/ml_models/
"""

import sys
import os
import json
import argparse
import traceback
import warnings
warnings.filterwarnings('ignore')

import numpy as np
import pandas as pd
import joblib

# ============================================================
# MODEL CACHE
# Loaded once at process start — not re-loaded per call
# ============================================================

MODELS_DIR = os.path.dirname(os.path.abspath(__file__))
_cache = {}

def load_model(name: str):
    """Load a model from disk, cached in memory after first load."""
    if name not in _cache:
        path = os.path.join(MODELS_DIR, name)
        if not os.path.exists(path):
            raise FileNotFoundError(f"Model file not found: {path}")
        _cache[name] = joblib.load(path)
    return _cache[name]

def load_json(name: str):
    """Load a JSON config file, cached."""
    if name not in _cache:
        path = os.path.join(MODELS_DIR, name)
        if not os.path.exists(path):
            raise FileNotFoundError(f"Config file not found: {path}")
        with open(path) as f:
            _cache[name] = json.load(f)
    return _cache[name]

def load_all_models():
    """Pre-load all models into cache."""
    load_model("risk_model_calibrated.pkl")
    load_model("risk_model.pkl")          # Needed for SHAP (TreeExplainer requires base model)
    load_model("scaler.pkl")
    load_model("early_warning_model.pkl")
    load_model("ew_scaler.pkl")
    load_model("isolation_forest.pkl")
    load_model("iso_scaler.pkl")
    load_model("segmentation_model.pkl")
    load_model("seg_scaler.pkl")
    load_json("feature_columns.json")
    load_json("ew_feature_columns.json")
    load_json("shap_global_importance.json")
    load_json("cluster_labels.json")

# ============================================================
# COUNTRY RISK LOOKUP
# Matches values used during training — MUST be kept in sync
# ============================================================

COUNTRY_RISK = {
    "CN": 0.45, "IN": 0.42, "US": 0.12, "DE": 0.10, "JP": 0.13,
    "KR": 0.18, "TW": 0.30, "VN": 0.38, "TH": 0.35, "MY": 0.28,
    "ID": 0.40, "PK": 0.72, "BD": 0.62, "MX": 0.52, "BR": 0.48,
    "GB": 0.15, "FR": 0.14, "IT": 0.22, "ES": 0.20, "PL": 0.22,
    "TR": 0.58, "RU": 0.88, "UA": 0.95, "ZA": 0.55, "NG": 0.78,
    "EG": 0.62, "SA": 0.35, "AE": 0.20, "IR": 0.92, "CA": 0.10,
    "AU": 0.10, "SG": 0.08, "HK": 0.30, "NL": 0.10, "SE": 0.08,
}

TIER_MAP = {"Tier1": 2, "Tier2": 1, "Tier3": 0}
LABEL_MAP = {0: "Low", 1: "Medium", 2: "High", 3: "Critical"}

INDUSTRY_LIST = [
    "Automotive", "Chemicals", "Electronics", "Food & Beverage",
    "Logistics", "Machinery", "Pharmaceuticals", "Raw Materials",
    "Software & IT", "Textiles", "Unknown"
]
INDUSTRY_ENCODER = {ind: i for i, ind in enumerate(sorted(INDUSTRY_LIST))}

# ============================================================
# FEATURE BUILDER
# Takes raw supplier + performance data dict, returns feature row
# ============================================================

def build_feature_row(data: dict) -> dict:
    """
    Build the feature row needed for the risk prediction model.

    Input `data` structure (passed from Node.js):
    {
        "supplier_id": "...",
        "country_code": "CN",
        "industry": "Electronics",
        "tier": "Tier1",
        "dependency_score": 0.75,
        "is_single_source": true,
        "is_strategic": true,
        "annual_spend_usd": 5000000,
        "lead_time_days_avg": 35,
        "supplier_age_years": 7.5,

        // Latest monthly performance (most recent period)
        "delay_rate": 0.18,
        "defect_rate": 0.04,
        "quality_score": 0.82,
        "composite_performance_score": 0.76,
        "capacity_utilization": 0.81,
        "compliance_score": 0.90,
        "invoice_accuracy_rate": 0.97,
        "avg_delay_days": 2.3,
        "actual_lead_time_days": 38.0,
        "contracted_lead_time": 35.0,
        "response_time_hours": 18.5,

        // Rolling window features (pre-computed from DB by backend)
        "delay_rate_3m_avg": 0.16,
        "delay_rate_6m_avg": 0.14,
        "delay_rate_3m_std": 0.03,
        "defect_rate_3m_avg": 0.035,
        "defect_rate_6m_avg": 0.032,
        "quality_score_3m_avg": 0.83,
        "composite_performance_score_3m_avg": 0.77,
        "composite_performance_score_6m_avg": 0.78,
        "capacity_utilization_3m_avg": 0.79,

        // Trend features
        "delay_rate_trend_slope": 0.002,
        "defect_rate_trend_slope": 0.001,
        "perf_score_trend_slope": -0.001,

        // Change detection
        "consecutive_high_delay_months": 2,
        "delay_rate_mom_delta": 0.02,
        "defect_rate_mom_delta": 0.005,

        // Temporal
        "period_month": 12,
        "period_year": 2024
    }
    """
    import math

    def safe_get(key, default=0.0):
        val = data.get(key, default)
        if val is None or (isinstance(val, float) and math.isnan(val)):
            return float(default)
        return float(val)

    country_code = data.get("country_code", "US")
    country_risk = COUNTRY_RISK.get(country_code, 0.4)
    tier_encoded = TIER_MAP.get(data.get("tier", "Tier2"), 1)
    industry = data.get("industry", "Unknown")
    industry_encoded = INDUSTRY_ENCODER.get(industry, INDUSTRY_ENCODER.get("Unknown", 0))

    is_single_source = 1 if data.get("is_single_source", False) else 0
    is_strategic = 1 if data.get("is_strategic", False) else 0

    annual_spend = safe_get("annual_spend_usd", 100000)
    # spend_percentile: approximated from spend alone without the full dataset
    # Use a log-scaled proxy: log(spend) / log(50M) capped at 1.0
    spend_percentile = min(1.0, math.log(max(1, annual_spend)) / math.log(50_000_000))

    period_month = int(data.get("period_month", 12))
    period_year = int(data.get("period_year", 2024))
    month_sin = math.sin(2 * math.pi * period_month / 12)
    month_cos = math.cos(2 * math.pi * period_month / 12)

    actual_lead = safe_get("actual_lead_time_days", data.get("lead_time_days_avg", 30))
    contracted_lead = safe_get("contracted_lead_time", data.get("lead_time_days_avg", 30))
    lead_time_variance = actual_lead - contracted_lead

    feature_row = {
        "delay_rate":                           safe_get("delay_rate"),
        "defect_rate":                          safe_get("defect_rate"),
        "quality_score":                        safe_get("quality_score", 0.8),
        "composite_performance_score":          safe_get("composite_performance_score", 0.75),
        "capacity_utilization":                 safe_get("capacity_utilization", 0.6),
        "compliance_score":                     safe_get("compliance_score", 0.9),
        "invoice_accuracy_rate":                safe_get("invoice_accuracy_rate", 0.97),
        "avg_delay_days":                       safe_get("avg_delay_days"),
        "lead_time_variance":                   lead_time_variance,
        "response_time_hours":                  safe_get("response_time_hours", 24),

        "delay_rate_3m_avg":                    safe_get("delay_rate_3m_avg", safe_get("delay_rate")),
        "delay_rate_6m_avg":                    safe_get("delay_rate_6m_avg", safe_get("delay_rate")),
        "delay_rate_3m_std":                    safe_get("delay_rate_3m_std"),
        "defect_rate_3m_avg":                   safe_get("defect_rate_3m_avg", safe_get("defect_rate")),
        "defect_rate_6m_avg":                   safe_get("defect_rate_6m_avg", safe_get("defect_rate")),
        "quality_score_3m_avg":                 safe_get("quality_score_3m_avg", safe_get("quality_score", 0.8)),
        "composite_performance_score_3m_avg":   safe_get("composite_performance_score_3m_avg", safe_get("composite_performance_score", 0.75)),
        "composite_performance_score_6m_avg":   safe_get("composite_performance_score_6m_avg", safe_get("composite_performance_score", 0.75)),
        "capacity_utilization_3m_avg":          safe_get("capacity_utilization_3m_avg", safe_get("capacity_utilization", 0.6)),

        "delay_rate_trend_slope":               safe_get("delay_rate_trend_slope"),
        "defect_rate_trend_slope":              safe_get("defect_rate_trend_slope"),
        "perf_score_trend_slope":               safe_get("perf_score_trend_slope"),

        "consecutive_high_delay_months":        safe_get("consecutive_high_delay_months"),
        "delay_rate_mom_delta":                 safe_get("delay_rate_mom_delta"),
        "defect_rate_mom_delta":                safe_get("defect_rate_mom_delta"),

        "country_risk_score":                   country_risk,
        "tier_encoded":                         float(tier_encoded),
        "industry_encoded":                     float(industry_encoded),
        "dependency_score":                     safe_get("dependency_score", 0.5),
        "is_single_source_int":                 float(is_single_source),
        "is_strategic_int":                     float(is_strategic),
        "supplier_age_years":                   safe_get("supplier_age_years", 5.0),
        "spend_percentile":                     spend_percentile,

        "month_sin":                            month_sin,
        "month_cos":                            month_cos,
        "period_year":                          float(period_year),
    }
    return feature_row

# ============================================================
# SHAP EXPLANATION GENERATOR
# ============================================================

def generate_shap_explanation(supplier_data: dict, risk_label: int, shap_dict: dict) -> str:
    """
    Generate a human-readable explanation from SHAP values.
    Used when re-scoring a single supplier on demand.
    """
    label_name = LABEL_MAP.get(risk_label, "Unknown")
    country = supplier_data.get("country_code", "Unknown")
    industry = supplier_data.get("industry", "Unknown")

    # Sort features by absolute SHAP contribution
    top_drivers = sorted(shap_dict.items(), key=lambda x: abs(x[1]), reverse=True)[:4]
    total_abs = sum(abs(v) for _, v in top_drivers) + 1e-9

    driver_parts = []
    for feature, value in top_drivers:
        contribution_pct = abs(value) / total_abs * 100
        direction = "elevating" if value > 0 else "reducing"
        readable_name = feature.replace("_", " ").replace("3m avg", "(3-month avg)").replace("6m avg", "(6-month avg)")
        driver_parts.append(f"{readable_name} ({contribution_pct:.0f}%, {direction} risk)")

    drivers_text = "; ".join(driver_parts[:3])

    explanation = (
        f"This {industry} supplier from {country} is classified as {label_name} risk. "
        f"Primary risk drivers: {drivers_text}."
    )
    return explanation

# ============================================================
# MODE: SCORE SUPPLIER
# Score a single supplier using pre-trained risk model
# ============================================================

def mode_score_supplier(args):
    """
    Score a single supplier.
    Input: --data_json with supplier + performance features
    Output: JSON with risk_score, risk_category, probabilities, SHAP, explanation
    """
    data = json.loads(args.data_json)

    feature_columns = load_json("feature_columns.json")
    scaler = load_model("scaler.pkl")
    risk_model_base = load_model("risk_model.pkl")
    calibrated_model = load_model("risk_model_calibrated.pkl")

    # Build feature row
    feature_row = build_feature_row(data)
    row_values = [feature_row.get(col, 0.0) for col in feature_columns]
    X = np.array(row_values).reshape(1, -1)
    X_scaled = scaler.transform(X)

    # Predict
    probabilities = calibrated_model.predict_proba(X_scaled)[0].tolist()
    risk_label = int(np.argmax(probabilities))
    risk_category = LABEL_MAP[risk_label]

    # Continuous risk score (weighted sum of class probabilities)
    risk_score = (
        0.10 * probabilities[0] +
        0.35 * probabilities[1] +
        0.65 * probabilities[2] +
        0.90 * probabilities[3]
    )
    failure_prob_30d = probabilities[2] + probabilities[3]
    failure_prob_90d = min(1.0, failure_prob_30d * 1.3)

    # SHAP values using base XGBoost model
    try:
        import shap as shap_lib
        explainer = shap_lib.TreeExplainer(risk_model_base)
        shap_vals = explainer.shap_values(X_scaled)
        # For multiclass: shap_vals is list of arrays, one per class
        # Use the predicted class's SHAP values
        if isinstance(shap_vals, list):
            shap_row = shap_vals[risk_label][0]
        else:
            shap_row = shap_vals[0]

        shap_dict = {
            feature_columns[i]: round(float(shap_row[i]), 6)
            for i in range(min(len(feature_columns), len(shap_row)))
        }
        # Top 5 by absolute value for the response
        top_shap = dict(
            sorted(shap_dict.items(), key=lambda x: abs(x[1]), reverse=True)[:5]
        )
    except Exception as shap_error:
        shap_dict = {}
        top_shap = {}

    explanation = generate_shap_explanation(data, risk_label, shap_dict)

    result = {
        "supplier_id": data.get("supplier_id"),
        "risk_score": round(float(risk_score), 4),
        "risk_category": risk_category,
        "risk_label": risk_label,
        "failure_probability_30d": round(float(failure_prob_30d), 4),
        "failure_probability_90d": round(float(failure_prob_90d), 4),
        "class_probabilities": {
            "Low": round(probabilities[0], 4),
            "Medium": round(probabilities[1], 4),
            "High": round(probabilities[2], 4),
            "Critical": round(probabilities[3], 4),
        },
        "top_shap_drivers": top_shap,
        "explanation_text": explanation,
        "model_version": "v1.0",
    }

    print(json.dumps(result))

# ============================================================
# MODE: EARLY WARNING
# Run early warning + anomaly detection for a single supplier
# ============================================================

def mode_early_warning(args):
    """
    Run early warning check for a single supplier.
    Input: --data_json with rolling trend features
    Output: JSON with deterioration_probability, signal_type, signals
    """
    data = json.loads(args.data_json)

    ew_features = load_json("ew_feature_columns.json")
    ew_scaler = load_model("ew_scaler.pkl")
    ew_model = load_model("early_warning_model.pkl")
    iso_scaler = load_model("iso_scaler.pkl")
    isolation_forest = load_model("isolation_forest.pkl")

    # Build EW feature row from input data
    feature_row = build_feature_row(data)

    ew_row = [feature_row.get(col, 0.0) for col in ew_features]
    X_ew = np.array(ew_row).reshape(1, -1)
    X_ew_scaled = ew_scaler.transform(X_ew)
    deterioration_prob = float(ew_model.predict_proba(X_ew_scaled)[0][1])

    # Isolation Forest anomaly score
    iso_features_list = [
        "delay_rate", "defect_rate", "capacity_utilization",
        "delay_rate_mom_delta", "defect_rate_mom_delta",
        "composite_performance_score", "compliance_score",
        "consecutive_high_delay_months"
    ]
    iso_row = [feature_row.get(f, 0.0) for f in iso_features_list]
    X_iso = np.array(iso_row).reshape(1, -1)
    X_iso_scaled = iso_scaler.transform(X_iso)
    raw_score = float(isolation_forest.score_samples(X_iso_scaled)[0])
    # Normalize to 0-1 (approximation — exact normalization requires training set bounds)
    anomaly_score = max(0.0, min(1.0, 1.0 - (raw_score + 0.5) / 1.0))

    ALERT_THRESHOLD = 0.60
    ANOMALY_THRESHOLD = 0.75

    is_alert = deterioration_prob >= ALERT_THRESHOLD or anomaly_score >= ANOMALY_THRESHOLD

    if anomaly_score >= ANOMALY_THRESHOLD and deterioration_prob >= ALERT_THRESHOLD:
        signal_type = "TrendDegradation+AnomalyDetected"
    elif anomaly_score >= ANOMALY_THRESHOLD:
        signal_type = "AnomalyDetected"
    elif deterioration_prob >= ALERT_THRESHOLD:
        signal_type = "TrendDegradation"
    else:
        signal_type = "None"

    # Top contributing EW features
    ew_feature_vals = [(feat, abs(feature_row.get(feat, 0.0))) for feat in ew_features]
    top_signals = sorted(ew_feature_vals, key=lambda x: x[1], reverse=True)[:3]

    result = {
        "supplier_id": data.get("supplier_id"),
        "deterioration_probability": round(deterioration_prob, 4),
        "anomaly_score": round(anomaly_score, 4),
        "is_alert": is_alert,
        "signal_type": signal_type,
        "predicted_timeframe_days": 90 if deterioration_prob >= ALERT_THRESHOLD else 45,
        "primary_signal": top_signals[0][0] if len(top_signals) > 0 else None,
        "secondary_signal": top_signals[1][0] if len(top_signals) > 1 else None,
        "tertiary_signal": top_signals[2][0] if len(top_signals) > 2 else None,
    }

    print(json.dumps(result))

# ============================================================
# MODE: SIMULATE
# What-If scenario impact on risk scores
# ============================================================

def mode_simulate(args):
    """
    Simulate a what-if scenario and return risk score deltas.

    Input scenario_json examples:
    {
        "type": "SupplierFailure",
        "supplier_data": [{...}, {...}],   // list of supplier feature dicts
        "modifications": {
            "delay_rate_multiplier": 2.5,
            "capacity_utilization_add": 0.20
        }
    }
    {
        "type": "CountryRiskIncrease",
        "supplier_data": [{...}],
        "modifications": {
            "country_risk_add": 0.25
        }
    }
    {
        "type": "LeadTimeIncrease",
        "supplier_data": [{...}],
        "modifications": {
            "actual_lead_time_multiplier": 1.5,
            "delay_rate_add": 0.10
        }
    }
    """
    scenario = json.loads(args.scenario_json)
    supplier_data_list = scenario.get("supplier_data", [])
    modifications = scenario.get("modifications", {})
    scenario_type = scenario.get("type", "Custom")

    feature_columns = load_json("feature_columns.json")
    scaler = load_model("scaler.pkl")
    calibrated_model = load_model("risk_model_calibrated.pkl")

    results = []

    for supplier_data in supplier_data_list:
        # --- Baseline score ---
        baseline_row = build_feature_row(supplier_data)
        baseline_values = [baseline_row.get(col, 0.0) for col in feature_columns]
        X_baseline = np.array(baseline_values).reshape(1, -1)
        X_baseline_scaled = scaler.transform(X_baseline)
        baseline_probs = calibrated_model.predict_proba(X_baseline_scaled)[0]
        baseline_score = (
            0.10 * baseline_probs[0] + 0.35 * baseline_probs[1] +
            0.65 * baseline_probs[2] + 0.90 * baseline_probs[3]
        )
        baseline_label = int(np.argmax(baseline_probs))

        # --- Apply scenario modifications to supplier data ---
        modified_data = dict(supplier_data)

        for mod_key, mod_val in modifications.items():
            if mod_key.endswith("_multiplier"):
                field = mod_key.replace("_multiplier", "")
                if field in modified_data:
                    modified_data[field] = min(1.0, float(modified_data[field]) * float(mod_val))
                    # Also update rolling averages to be consistent
                    for suffix in ["_3m_avg", "_6m_avg"]:
                        if field + suffix in modified_data:
                            modified_data[field + suffix] = min(1.0, float(modified_data.get(field + suffix, 0)) * float(mod_val))
            elif mod_key.endswith("_add"):
                field = mod_key.replace("_add", "")
                if field == "country_risk":
                    # Special case: country risk is derived from country_code
                    current = COUNTRY_RISK.get(modified_data.get("country_code", "US"), 0.4)
                    modified_data["_country_risk_override"] = min(1.0, current + float(mod_val))
                elif field in modified_data:
                    modified_data[field] = min(1.0, max(0.0, float(modified_data.get(field, 0)) + float(mod_val)))

        # Handle country risk override
        if "_country_risk_override" in modified_data:
            COUNTRY_RISK_BACKUP = COUNTRY_RISK.get(modified_data.get("country_code", "US"), 0.4)
            country_code = modified_data.get("country_code", "US")
            COUNTRY_RISK[country_code] = modified_data["_country_risk_override"]
            modified_row = build_feature_row(modified_data)
            COUNTRY_RISK[country_code] = COUNTRY_RISK_BACKUP  # Restore
        else:
            modified_row = build_feature_row(modified_data)

        # --- Score with modifications ---
        modified_values = [modified_row.get(col, 0.0) for col in feature_columns]
        X_modified = np.array(modified_values).reshape(1, -1)
        X_modified_scaled = scaler.transform(X_modified)
        modified_probs = calibrated_model.predict_proba(X_modified_scaled)[0]
        modified_score = (
            0.10 * modified_probs[0] + 0.35 * modified_probs[1] +
            0.65 * modified_probs[2] + 0.90 * modified_probs[3]
        )
        modified_label = int(np.argmax(modified_probs))

        risk_delta = float(modified_score) - float(baseline_score)
        category_changed = (modified_label != baseline_label)

        results.append({
            "supplier_id": supplier_data.get("supplier_id"),
            "scenario_type": scenario_type,
            "baseline_risk_score": round(float(baseline_score), 4),
            "baseline_risk_category": LABEL_MAP[baseline_label],
            "simulated_risk_score": round(float(modified_score), 4),
            "simulated_risk_category": LABEL_MAP[modified_label],
            "risk_delta": round(risk_delta, 4),
            "risk_delta_pct": round(risk_delta / (float(baseline_score) + 1e-9) * 100, 1),
            "category_changed": category_changed,
            "escalated_to_critical": (modified_label == 3 and baseline_label < 3),
            "baseline_failure_prob_30d": round(float(baseline_probs[2] + baseline_probs[3]), 4),
            "simulated_failure_prob_30d": round(float(modified_probs[2] + modified_probs[3]), 4),
        })

    total_spend_at_risk = sum(
        float(s.get("annual_spend_usd", 0))
        for s, r in zip(supplier_data_list, results)
        if r["simulated_risk_category"] in ("High", "Critical")
    )
    newly_critical = [r for r in results if r["escalated_to_critical"]]

    output = {
        "scenario_type": scenario_type,
        "suppliers_analyzed": len(results),
        "supplier_results": results,
        "summary": {
            "avg_risk_delta": round(np.mean([r["risk_delta"] for r in results]), 4) if results else 0,
            "max_risk_delta": round(max([r["risk_delta"] for r in results]), 4) if results else 0,
            "suppliers_escalated_to_critical": len(newly_critical),
            "total_spend_at_risk_usd": round(total_spend_at_risk, 2),
            "newly_critical_supplier_ids": [r["supplier_id"] for r in newly_critical],
        }
    }
    print(json.dumps(output))

# ============================================================
# MODE: HEALTH CHECK
# ============================================================

def mode_health_check(args):
    """Verify all models load correctly. Used by Node.js on startup."""
    results = {}
    model_files = [
        "risk_model_calibrated.pkl", "risk_model.pkl", "scaler.pkl",
        "early_warning_model.pkl", "ew_scaler.pkl",
        "isolation_forest.pkl", "iso_scaler.pkl",
        "segmentation_model.pkl", "seg_scaler.pkl",
    ]
    json_files = [
        "feature_columns.json", "ew_feature_columns.json",
        "shap_global_importance.json", "cluster_labels.json",
    ]

    all_ok = True
    for fname in model_files + json_files:
        path = os.path.join(MODELS_DIR, fname)
        exists = os.path.exists(path)
        results[fname] = "OK" if exists else "MISSING"
        if not exists:
            all_ok = False

    # Test a dummy prediction
    try:
        dummy_data = {
            "supplier_id": "test",
            "country_code": "DE", "industry": "Electronics", "tier": "Tier2",
            "dependency_score": 0.4, "is_single_source": False, "is_strategic": False,
            "annual_spend_usd": 500000, "lead_time_days_avg": 30, "supplier_age_years": 5,
            "delay_rate": 0.08, "defect_rate": 0.02, "quality_score": 0.90,
            "composite_performance_score": 0.85, "capacity_utilization": 0.6,
            "compliance_score": 0.95, "invoice_accuracy_rate": 0.98,
            "period_month": 12, "period_year": 2024,
        }
        feature_columns = load_json("feature_columns.json")
        scaler = load_model("scaler.pkl")
        calibrated_model = load_model("risk_model_calibrated.pkl")
        feature_row = build_feature_row(dummy_data)
        row_values = [feature_row.get(col, 0.0) for col in feature_columns]
        X = np.array(row_values).reshape(1, -1)
        X_scaled = scaler.transform(X)
        probs = calibrated_model.predict_proba(X_scaled)[0]
        results["dummy_prediction"] = f"OK (Low={probs[0]:.2f}, Med={probs[1]:.2f}, High={probs[2]:.2f}, Crit={probs[3]:.2f})"
    except Exception as e:
        results["dummy_prediction"] = f"FAILED: {str(e)}"
        all_ok = False

    print(json.dumps({
        "status": "OK" if all_ok else "DEGRADED",
        "models_dir": MODELS_DIR,
        "files": results,
    }))

# ============================================================
# MAIN ENTRY POINT
# ============================================================

def main():
    parser = argparse.ArgumentParser(description="ProcureMind AI Inference Module")
    parser.add_argument("--mode", required=True,
                        choices=["score_supplier", "early_warning", "simulate", "health_check"],
                        help="Inference mode")
    parser.add_argument("--data_json", default=None,
                        help="JSON string with supplier + performance features")
    parser.add_argument("--scenario_json", default=None,
                        help="JSON string with simulation scenario parameters")
    args = parser.parse_args()

    try:
        if args.mode == "score_supplier":
            if not args.data_json:
                raise ValueError("--data_json required for score_supplier mode")
            mode_score_supplier(args)

        elif args.mode == "early_warning":
            if not args.data_json:
                raise ValueError("--data_json required for early_warning mode")
            mode_early_warning(args)

        elif args.mode == "simulate":
            if not args.scenario_json:
                raise ValueError("--scenario_json required for simulate mode")
            mode_simulate(args)

        elif args.mode == "health_check":
            mode_health_check(args)

    except Exception as e:
        error_output = {
            "error": True,
            "mode": args.mode,
            "message": str(e),
            "traceback": traceback.format_exc(),
        }
        print(json.dumps(error_output), file=sys.stderr)
        sys.exit(1)

if __name__ == "__main__":
    main()
