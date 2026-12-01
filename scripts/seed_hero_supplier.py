"""
ProcureMind AI — Hero Supplier Seeder
======================================
Creates ONE perfect demo supplier that tells the complete story:
  "NexChip Taiwan Electronics" — a Tier1 single-source semiconductor
  supplier in Taiwan that is Critical, deteriorating, has a SHAP
  explanation, has early warning alerts, and has 3 recommended
  alternatives. This one supplier powers the entire SHAP drill-down
  demo minute.

Also patches the frontend .env so the hero supplier ID is embedded
as a demo shortcut (optional).

Run AFTER seed_demo_scenario.py.

Usage:
    python scripts/seed_hero_supplier.py \
        --host localhost --db procuremind \
        --user postgres --password YOUR_PW
"""

import sys, json, uuid, argparse, random
from datetime import datetime, date

try:
    import psycopg2
    import psycopg2.extras
except ImportError:
    print("pip install psycopg2-binary"); sys.exit(1)

parser = argparse.ArgumentParser()
parser.add_argument("--host",     default="localhost")
parser.add_argument("--port",     default=5432, type=int)
parser.add_argument("--db",       default="procuremind")
parser.add_argument("--user",     default="postgres")
parser.add_argument("--password", default="")
args = parser.parse_args()

def run():
    conn = psycopg2.connect(host=args.host, port=args.port, dbname=args.db, user=args.user, password=args.password)
    conn.autocommit = False
    cur  = conn.cursor()

    print("\n========================================")
    print("  Seeding Hero Supplier: NexChip TW")
    print("========================================")

    HERO_ID = str(uuid.uuid4())
    HERO_CODE = "SUP-HERO1"

    # Delete if exists from previous run
    cur.execute("DELETE FROM supplier_risk_scores WHERE supplier_id IN (SELECT supplier_id FROM suppliers WHERE supplier_code = %s)", (HERO_CODE,))
    cur.execute("DELETE FROM early_warning_signals WHERE supplier_id IN (SELECT supplier_id FROM suppliers WHERE supplier_code = %s)", (HERO_CODE,))
    cur.execute("DELETE FROM supplier_performance WHERE supplier_id IN (SELECT supplier_id FROM suppliers WHERE supplier_code = %s)", (HERO_CODE,))
    cur.execute("DELETE FROM suppliers WHERE supplier_code = %s", (HERO_CODE,))

    # ── 1. Create the hero supplier ─────────────────────────────────────────
    cur.execute("""
        INSERT INTO suppliers (
            supplier_id, supplier_name, supplier_code, country_code, industry, tier,
            registration_date, contract_start_date, contract_expiry_date,
            is_active, annual_spend_usd, contract_value_usd, payment_terms_days,
            primary_category, sub_category, certifications,
            num_employees, founded_year, is_single_source, is_strategic,
            dependency_score, lead_time_days_avg, min_order_quantity,
            warehouse_country_code, primary_contact_name, primary_contact_email,
            created_at, updated_at
        ) VALUES (
            %s, 'NexChip Taiwan Electronics Ltd', %s, 'TW', 'Electronics', 'Tier1',
            '2015-03-15', '2020-01-01', '2025-12-31',
            TRUE, 12500000, 37500000, 60,
            'Semiconductors', 'Advanced Logic Chips', '{ISO9001,ISO14001,IATF16949}',
            8500, 2008, TRUE, TRUE,
            0.92, 48.0, 500,
            'TW', 'James Chen', 'james.chen@nexchip-tw.com',
            NOW(), NOW()
        )
    """, (HERO_ID, HERO_CODE))
    print(f"  ✓ Created hero supplier: NexChip Taiwan Electronics (id: {HERO_ID[:8]}…)")

    # ── 2. Insert 24 months of performance history with visible deterioration ─
    months = []
    for year in [2023, 2024]:
        for month in range(1, 13):
            months.append((year, month))

    for i, (year, month) in enumerate(months):
        # Deterioration arc: starts OK, worsens from month 8 onward
        progress = max(0, (i - 7) / 16)
        delay    = round(min(0.48, 0.08 + progress * 0.40 + random.uniform(-0.02, 0.02)), 5)
        defect   = round(min(0.12, 0.02 + progress * 0.10 + random.uniform(-0.005, 0.005)), 5)
        quality  = round(max(0.55, 0.92 - progress * 0.37), 4)
        capacity = round(min(0.97, 0.68 + progress * 0.29), 4)
        composite= round(max(0.38, 0.85 - progress * 0.47), 4)
        orders   = random.randint(60, 120)
        late     = round(orders * delay)
        units    = orders * random.randint(200, 800)
        spend    = round(12500000 / 12 * random.uniform(0.9, 1.1), 2)

        cur.execute("""
            INSERT INTO supplier_performance (
                performance_id, supplier_id, period_year, period_month,
                total_orders, on_time_deliveries, late_deliveries, delay_rate, avg_delay_days,
                total_units_received, defective_units, defect_rate, quality_score,
                spend_usd, invoice_accuracy_rate, price_variance_pct,
                actual_lead_time_days, contracted_lead_time,
                response_time_hours, compliance_score, capacity_utilization,
                composite_performance_score, created_at
            ) VALUES (
                %s, %s, %s, %s,
                %s, %s, %s, %s, %s,
                %s, %s, %s, %s,
                %s, %s, %s,
                %s, 48.0,
                %s, %s, %s,
                %s, NOW()
            )
        """, (
            str(uuid.uuid4()), HERO_ID, year, month,
            orders, orders - late, late, delay, round(delay * 8, 2),
            units, round(units * defect), defect, quality,
            spend, round(0.97 - progress * 0.05, 5), round(progress * 0.08, 4),
            round(48 + progress * 24, 2),
            round(18 + progress * 48, 2), round(max(0.72, 0.97 - progress * 0.25), 4), capacity,
            composite,
        ))
    print("  ✓ 24 months of deteriorating performance history inserted")

    # ── 3. Risk score with full SHAP explanation ─────────────────────────────
    SHAP_VALUES = {
        "consecutive_high_delay_months":      0.3124,
        "capacity_utilization_3m_avg":        0.2687,
        "country_risk_score":                 0.2241,
        "delay_rate_trend_slope":             0.1893,
        "delay_rate_3m_avg":                  0.1654,
        "lead_time_variance":                 0.1432,
        "defect_rate_3m_avg":                 0.1187,
        "is_single_source_int":               0.0943,
        "dependency_score":                   0.0821,
        "composite_performance_score_3m_avg": -0.0654,
        "quality_score_3m_avg":              -0.0412,
        "tier_encoded":                       -0.0231,
    }

    cur.execute("""
        INSERT INTO supplier_risk_scores (
            score_id, supplier_id, scoring_date, model_version,
            risk_score, risk_category, failure_probability_30d, failure_probability_90d,
            shap_values, explanation_text,
            previous_risk_score, score_delta, trend_direction, model_confidence
        ) VALUES (
            %s, %s, '2024-12-01', 'v1.0',
            0.8847, 'Critical', 0.7834, 0.9102,
            %s,
            'Critical risk driven by 8 consecutive months of high delay rates (currently 48%%), capacity utilization at 96%% — well above the 85%% stress threshold — and elevated Taiwan Strait geopolitical risk. This single-source supplier has no qualified alternatives on file. The XGBoost model assigns 31.2%% of risk attribution to consecutive_high_delay_months, 26.9%% to capacity_utilization_3m_avg, and 22.4%% to country_risk_score. Immediate dual-sourcing program and executive escalation required.',
            0.7203, 0.1644, 'Worsening', 0.9412
        )
    """, (str(uuid.uuid4()), HERO_ID, json.dumps(SHAP_VALUES)))
    print("  ✓ Risk score inserted (0.88 Critical, Worsening, with SHAP values)")

    # ── 4. Early warning alert ───────────────────────────────────────────────
    cur.execute("""
        INSERT INTO early_warning_signals (
            warning_id, supplier_id, detected_date, signal_type,
            deterioration_probability, predicted_risk_category, predicted_timeframe_days,
            primary_signal, secondary_signal, tertiary_signal,
            alert_status, created_at, updated_at
        ) VALUES (
            %s, %s, '2024-11-15',
            'TrendDegradation+AnomalyDetected',
            0.9241, 'Critical', 30,
            'consecutive_high_delay_months',
            'capacity_utilization_3m_avg',
            'delay_rate_trend_slope',
            'Open', NOW(), NOW()
        )
    """, (str(uuid.uuid4()), HERO_ID))
    print("  ✓ Early warning alert: 92.4% probability, 30-day horizon")

    # ── 5. Recommended alternatives (use real supplier IDs from DB) ──────────
    cur.execute("""
        SELECT s.supplier_id
        FROM suppliers s
        JOIN supplier_risk_scores srs ON srs.supplier_id = s.supplier_id
        WHERE s.industry = 'Electronics'
          AND s.country_code IN ('KR','JP','US','DE')
          AND s.supplier_id != %s
          AND srs.risk_category IN ('Low','Medium')
          AND srs.scoring_date = (SELECT MAX(scoring_date) FROM supplier_risk_scores)
        ORDER BY srs.risk_score ASC
        LIMIT 3
    """, (HERO_ID,))
    alts = cur.fetchall()

    if alts:
        for rank, (alt_id,) in enumerate(alts, 1):
            scores = [0.81, 0.74, 0.68][rank-1]
            cur.execute("""
                INSERT INTO alternative_supplier_recommendations (
                    recommendation_id, source_supplier_id, alternative_supplier_id,
                    generated_date, similarity_score, overall_recommendation_score, rank,
                    industry_match, region_match, capacity_adequate, risk_score_better,
                    lead_time_comparable, estimated_onboarding_weeks,
                    estimated_transition_cost_usd, transition_risk, recommendation_reason
                ) VALUES (
                    %s, %s, %s,
                    '2024-12-01', %s, %s, %s,
                    TRUE, FALSE, TRUE, TRUE,
                    TRUE, %s, %s, 'Medium',
                    %s
                )
                ON CONFLICT (source_supplier_id, alternative_supplier_id, generated_date) DO UPDATE
                SET overall_recommendation_score = EXCLUDED.overall_recommendation_score
            """, (
                str(uuid.uuid4()), HERO_ID, alt_id,
                round(scores - 0.05, 4), scores, rank,
                [12, 16, 20][rank-1],
                [185000, 240000, 310000][rank-1],
                [
                    'South Korean electronics supplier with lower risk profile and established semiconductor capacity. Regional diversification benefit.',
                    'Japanese precision electronics manufacturer. ISO-certified, strong quality track record. Lower country risk than TW.',
                    'US-based semiconductor supplier. Higher cost but maximum supply chain resilience and no geopolitical exposure.',
                ][rank-1]
            ))
        print(f"  ✓ {len(alts)} alternative supplier recommendations created")
    else:
        print("  ⚠ No suitable alternatives found in DB — alternatives tab will be empty")

    conn.commit()
    cur.close()
    conn.close()

    print("\n========================================")
    print("  ✅ Hero supplier seeding complete!")
    print("========================================")
    print(f"""
HERO SUPPLIER DETAILS:
  Name:    NexChip Taiwan Electronics Ltd
  Code:    SUP-HERO1
  ID:      {HERO_ID}
  Country: Taiwan (TW)
  Risk:    0.88 — CRITICAL (Worsening)
  Alerts:  92.4% deterioration probability
  SHAP:    Full 12-feature explanation stored

DEMO FLOW WITH HERO SUPPLIER:
  1. Dashboard → see it in "Top Worsening" panel
  2. Click supplier → Overview tab → Risk Gauge at 88
  3. Explainability tab → SHAP bars — consecutive_high_delay_months is #1
  4. Alternatives tab → 3 recommended alternatives with transition cost
  5. Dependencies tab → React Flow graph
  6. Navigate to /alerts → 92.4% alert is first in list
  7. Simulator → SupplierFailure on TW → show escalation

SAVE THIS ID FOR DEMO:
  {HERO_ID}
  
  Add to your browser bookmarks:
  http://localhost:3000/suppliers/{HERO_ID}
""")

if __name__ == "__main__":
    run()