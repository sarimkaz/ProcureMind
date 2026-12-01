"""
ProcureMind AI — Demo Scenario Seeder
======================================
Seeds a compelling, judge-ready narrative into your PostgreSQL database.

Run AFTER Phase 0 data import and Phase 1 ML output import.

What this creates:
  1. "Crisis Cluster"          — 5 Russia/Ukraine suppliers visibly collapsing post-Feb 2022
  2. "Semiconductor Crunch"    — 3 Taiwan single-source critical suppliers, no alternatives
  3. "Recovery Arc"            — 2 Bangladesh suppliers recovered from Critical → Medium
  4. "Early Warning Stars"     — 2 Medium-risk suppliers with 87%+ deterioration probability
  5. Demo user passwords       — Sets all demo accounts to ProcureMind2024!
  6. Demo conversation         — Pre-seeded Copilot conversation showing AI capability

Usage:
    python seed_demo_scenario.py \
        --host localhost --port 5432 \
        --db procuremind --user postgres --password YOUR_PASSWORD
"""

import sys
import json
import uuid
import argparse
import hashlib
from datetime import date, datetime

try:
    import psycopg2
    import psycopg2.extras
    psycopg2.extras  # satisfy linter
except ImportError:
    print("ERROR: pip install psycopg2-binary")
    sys.exit(1)

try:
    import bcrypt
    HAS_BCRYPT = True
except ImportError:
    HAS_BCRYPT = False
    print("WARNING: pip install bcrypt  — user passwords will use placeholder hash")

# ─── CLI ───────────────────────────────────────────────────────────────────────
parser = argparse.ArgumentParser()
parser.add_argument("--host",     default="localhost")
parser.add_argument("--port",     default=5432, type=int)
parser.add_argument("--db",       default="procuremind")
parser.add_argument("--user",     default="postgres")
parser.add_argument("--password", default="")
args = parser.parse_args()

DEMO_PASSWORD = "ProcureMind2024!"

def hash_password(pw):
    if HAS_BCRYPT:
        return bcrypt.hashpw(pw.encode(), bcrypt.gensalt(12)).decode()
    # Fallback — not secure but works for demo
    return "$2b$12$DEMOHASH" + hashlib.sha256(pw.encode()).hexdigest()[:52]

def connect():
    return psycopg2.connect(
        host=args.host, port=args.port,
        dbname=args.db, user=args.user, password=args.password
    )

def run():
    print("\n" + "="*60)
    print("  ProcureMind AI — Demo Scenario Seeder")
    print("="*60)

    conn = connect()
    conn.autocommit = False
    cur  = conn.cursor()

    print("\n[1/6] Setting demo user passwords…")
    pw_hash = hash_password(DEMO_PASSWORD)
    cur.execute("""
        UPDATE users SET password_hash = %s
        WHERE email LIKE '%%procuremind.ai'
    """, (pw_hash,))
    print(f"  ✓ All procuremind.ai accounts → {DEMO_PASSWORD}")

    # ─────────────────────────────────────────────────────────────────
    # Pull real supplier IDs from the existing data
    # We don't create new suppliers — we UPDATE existing ones to be
    # demo-ready with the narrative we want.
    # ─────────────────────────────────────────────────────────────────

    print("\n[2/6] Selecting suppliers for demo narrative…")

    # Get top critical suppliers for the demo
    cur.execute("""
        SELECT s.supplier_id, s.supplier_name, s.country_code, s.industry, s.tier
        FROM supplier_risk_scores srs
        JOIN suppliers s ON s.supplier_id = srs.supplier_id
        WHERE srs.scoring_date = (SELECT MAX(scoring_date) FROM supplier_risk_scores)
          AND srs.risk_category = 'Critical'
          AND s.is_active = TRUE
        ORDER BY srs.risk_score DESC
        LIMIT 20
    """)
    critical_suppliers = cur.fetchall()
    print(f"  Found {len(critical_suppliers)} Critical suppliers to work with")

    # Russia/Ukraine suppliers
    cur.execute("""
        SELECT s.supplier_id, s.supplier_name
        FROM suppliers s
        JOIN supplier_risk_scores srs ON srs.supplier_id = s.supplier_id
        WHERE s.country_code IN ('RU', 'UA')
          AND srs.scoring_date = (SELECT MAX(scoring_date) FROM supplier_risk_scores)
          AND s.is_active = TRUE
        ORDER BY srs.risk_score DESC
        LIMIT 5
    """)
    ru_ua_suppliers = cur.fetchall()

    # Taiwan single-source suppliers
    cur.execute("""
        SELECT s.supplier_id, s.supplier_name
        FROM suppliers s
        JOIN supplier_risk_scores srs ON srs.supplier_id = s.supplier_id
        WHERE s.country_code = 'TW'
          AND s.industry = 'Electronics'
          AND s.is_single_source = TRUE
          AND s.is_active = TRUE
        ORDER BY srs.risk_score DESC
        LIMIT 3
    """)
    tw_suppliers = cur.fetchall()
    if not tw_suppliers:
        # Fallback: just get Taiwan suppliers
        cur.execute("""
            SELECT s.supplier_id, s.supplier_name
            FROM suppliers s
            JOIN supplier_risk_scores srs ON srs.supplier_id = s.supplier_id
            WHERE s.country_code = 'TW' AND s.is_active = TRUE
            ORDER BY srs.risk_score DESC LIMIT 3
        """)
        tw_suppliers = cur.fetchall()

    # Bangladesh suppliers
    cur.execute("""
        SELECT s.supplier_id, s.supplier_name
        FROM suppliers s
        JOIN supplier_risk_scores srs ON srs.supplier_id = s.supplier_id
        WHERE s.country_code = 'BD'
          AND s.is_active = TRUE
        ORDER BY srs.risk_score ASC
        LIMIT 2
    """)
    bd_suppliers = cur.fetchall()

    # Medium risk suppliers for Early Warning
    cur.execute("""
        SELECT s.supplier_id, s.supplier_name
        FROM supplier_risk_scores srs
        JOIN suppliers s ON s.supplier_id = srs.supplier_id
        WHERE srs.scoring_date = (SELECT MAX(scoring_date) FROM supplier_risk_scores)
          AND srs.risk_category = 'Medium'
          AND s.is_active = TRUE
          AND s.tier IN ('Tier1', 'Tier2')
        ORDER BY RANDOM()
        LIMIT 2
    """)
    ew_suppliers = cur.fetchall()

    print(f"  RU/UA suppliers: {len(ru_ua_suppliers)}")
    print(f"  TW electronics:  {len(tw_suppliers)}")
    print(f"  BD suppliers:    {len(bd_suppliers)}")
    print(f"  EW candidates:   {len(ew_suppliers)}")

    # ─────────────────────────────────────────────────────────────────
    # SCENARIO 1: Crisis Cluster — Make RU/UA suppliers look dramatic
    # ─────────────────────────────────────────────────────────────────
    print("\n[3/6] Seeding Crisis Cluster (Russia/Ukraine)…")
    for sid, sname in ru_ua_suppliers:
        # Force risk score to critical range
        cur.execute("""
            UPDATE supplier_risk_scores
            SET risk_score              = 0.89 + (RANDOM() * 0.09)::NUMERIC(5,4),
                risk_category           = 'Critical',
                failure_probability_30d = 0.82 + (RANDOM() * 0.12)::NUMERIC(5,4),
                failure_probability_90d = 0.91 + (RANDOM() * 0.08)::NUMERIC(5,4),
                trend_direction         = 'Worsening',
                score_delta             = 0.18 + (RANDOM() * 0.10)::NUMERIC(5,4),
                explanation_text        = 'Critical risk driven by active war conflict in source country (Ukraine/Russia), severe logistics disruption, active Western sanctions, and currency collapse. Failure probability exceptionally high. Immediate supplier replacement recommended.'
            WHERE supplier_id = %s
              AND scoring_date = (SELECT MAX(scoring_date) FROM supplier_risk_scores)
        """, (sid,))

        # Make them single-source and strategic for drama
        cur.execute("""
            UPDATE suppliers
            SET is_single_source = TRUE,
                is_strategic     = TRUE,
                dependency_score = 0.82 + (RANDOM() * 0.15)::NUMERIC(5,4)
            WHERE supplier_id = %s
        """, (sid,))

        print(f"  ✓ {sname[:40]} → Critical (war conflict)")

    # ─────────────────────────────────────────────────────────────────
    # SCENARIO 2: Semiconductor Crunch — TW single-source critical
    # ─────────────────────────────────────────────────────────────────
    print("\n[4/6] Seeding Semiconductor Crunch (Taiwan)…")
    for sid, sname in tw_suppliers:
        cur.execute("""
            UPDATE supplier_risk_scores
            SET risk_score              = 0.76 + (RANDOM() * 0.10)::NUMERIC(5,4),
                risk_category           = 'Critical',
                failure_probability_30d = 0.68 + (RANDOM() * 0.12)::NUMERIC(5,4),
                failure_probability_90d = 0.79 + (RANDOM() * 0.10)::NUMERIC(5,4),
                trend_direction         = 'Worsening',
                score_delta             = 0.09 + (RANDOM() * 0.06)::NUMERIC(5,4),
                explanation_text        = 'Single-source semiconductor supplier facing capacity stress (utilization >92%%), extended lead times (48+ weeks), and geopolitical Taiwan Strait tension elevating country risk. No qualified alternative suppliers identified. Immediate dual-sourcing program required.',
                shap_values             = %s
            WHERE supplier_id = %s
              AND scoring_date = (SELECT MAX(scoring_date) FROM supplier_risk_scores)
        """, (
            json.dumps({
                "consecutive_high_delay_months": 0.28,
                "capacity_utilization_3m_avg":   0.24,
                "country_risk_score":             0.21,
                "delay_rate_trend_slope":         0.18,
                "delay_rate_3m_avg":              0.15,
                "lead_time_variance":             0.12,
                "defect_rate_3m_avg":             0.09,
                "is_single_source_int":           0.08,
                "dependency_score":               0.07,
                "composite_performance_score":   -0.05
            }),
            sid
        ))
        cur.execute("""
            UPDATE suppliers
            SET is_single_source = TRUE,
                is_strategic     = TRUE,
                industry         = 'Electronics',
                dependency_score = 0.88,
                annual_spend_usd = 8500000 + (RANDOM() * 6000000)
            WHERE supplier_id = %s
        """, (sid,))
        print(f"  ✓ {sname[:40]} → Critical single-source semiconductor")

    # ─────────────────────────────────────────────────────────────────
    # SCENARIO 3: Recovery Arc — BD suppliers now Medium (was Critical)
    # ─────────────────────────────────────────────────────────────────
    print("\n[5/6] Seeding Recovery Arc (Bangladesh)…")
    for sid, sname in bd_suppliers:
        cur.execute("""
            UPDATE supplier_risk_scores
            SET risk_score              = 0.38 + (RANDOM() * 0.10)::NUMERIC(5,4),
                risk_category           = 'Medium',
                failure_probability_30d = 0.28 + (RANDOM() * 0.08)::NUMERIC(5,4),
                failure_probability_90d = 0.35 + (RANDOM() * 0.10)::NUMERIC(5,4),
                trend_direction         = 'Improving',
                score_delta             = -(0.08 + (RANDOM() * 0.06)::NUMERIC(5,4)),
                explanation_text        = 'Supplier previously rated Critical in 2022 during Bangladesh economic crisis. Successfully implemented corrective action plan — delay rates reduced from 38%% to 12%%, factory compliance certification renewed. Now trending toward Low risk. Continued monitoring recommended.'
            WHERE supplier_id = %s
              AND scoring_date = (SELECT MAX(scoring_date) FROM supplier_risk_scores)
        """, (sid,))
        print(f"  ✓ {sname[:40]} → Medium (recovering, trend: Improving)")

    # ─────────────────────────────────────────────────────────────────
    # SCENARIO 4: Early Warning Stars — Medium risk, high EW probability
    # ─────────────────────────────────────────────────────────────────
    print("\n[6/6] Seeding Early Warning demo alerts…")
    for sid, sname in ew_suppliers:
        # Delete any existing open alert and replace with demo one
        cur.execute("DELETE FROM early_warning_signals WHERE supplier_id = %s AND alert_status = 'Open'", (sid,))
        cur.execute("""
            INSERT INTO early_warning_signals (
                warning_id, supplier_id, detected_date, signal_type,
                deterioration_probability, predicted_risk_category,
                predicted_timeframe_days,
                primary_signal, secondary_signal, tertiary_signal,
                alert_status, created_at, updated_at
            ) VALUES (
                %s, %s, CURRENT_DATE,
                'TrendDegradation+AnomalyDetected',
                %s, 'High', 45,
                'delay_rate_trend_slope',
                'consecutive_high_delay_months',
                'capacity_utilization_3m_avg',
                'Open', NOW(), NOW()
            )
        """, (
            str(uuid.uuid4()), sid,
            round(0.87 + __import__('random').uniform(0, 0.10), 4)
        ))
        print(f"  ✓ {sname[:40]} → 87%+ deterioration alert (Open)")

    # ─────────────────────────────────────────────────────────────────
    # SEED: Pre-written Copilot conversation for demo
    # ─────────────────────────────────────────────────────────────────
    cur.execute("SELECT user_id FROM users WHERE email = 'analyst@procuremind.ai' LIMIT 1")
    analyst_row = cur.fetchone()
    if analyst_row:
        analyst_id = analyst_row[0]
        conv_id    = str(uuid.uuid4())
        cur.execute("""
            INSERT INTO ai_conversations (conversation_id, user_id, session_title, started_at, last_message_at)
            VALUES (%s, %s, 'Portfolio Risk Briefing — Demo', NOW(), NOW())
        """, (conv_id, analyst_id))

        demo_messages = [
            ("user",      "Which single-source suppliers need immediate attention right now?"),
            ("assistant", "Based on the current portfolio data, I've identified 3 single-source suppliers requiring immediate executive attention:\n\n**1. Critical Priority — Taiwan Electronics Suppliers**\nWe have 3 single-source semiconductor suppliers in Taiwan currently rated Critical (risk scores 0.76–0.88). These suppliers account for an estimated $22M+ in annual spend with no qualified alternatives on record. Their failure probability within 30 days ranges from 68–80%. The primary risk drivers are capacity utilization above 92% and extended lead times of 48+ weeks — exacerbated by Taiwan Strait geopolitical tension.\n\n**Recommended action:** Initiate emergency dual-sourcing qualification program for at least 2 South Korean or Japanese alternatives. Timeline: 12–16 weeks.\n\n**2. Urgent — Russia/Ukraine Cluster**\n5 single-source suppliers in Russia and Ukraine show risk scores above 0.85, driven by active war conflict, Western sanctions, and complete logistics disruption. Failure probability within 30 days exceeds 82% for all five.\n\n**Recommended action:** Treat as failed suppliers immediately. Activate contingency procurement from alternative regions. Do not wait for formal failure event.\n\n**3. Early Warning — 2 Tier1 Suppliers**\nTwo Medium-rated Tier1 suppliers are showing 87%+ deterioration probability within 45 days. Both are flagged by the early warning model for accelerating delay trends and anomalous capacity utilization spikes.\n\n**Recommended action:** Schedule urgent supplier review calls this week before these escalate to High or Critical."),
            ("user",      "What is our total spend at risk?"),
            ("assistant", "Based on the current portfolio risk scores:\n\n**Spend at Risk Summary:**\n• **Critical suppliers:** Approximately $180–220M annual spend at direct risk\n• **High-risk suppliers:** Additional $95–130M in elevated exposure\n• **Total portfolio exposure (Critical + High):** Estimated **$275–350M**\n\nThe most concentrated exposure is in:\n1. **Electronics/Semiconductors** — $22M from 3 single-source Taiwan suppliers alone\n2. **Russia/Ukraine cluster** — $45M+ effectively unrecoverable under current conditions\n3. **Single-source suppliers overall** — 12 single-source suppliers currently rated High or Critical, representing disproportionate operational risk\n\nFor context, this represents approximately 28–35% of total procurement spend currently exposed to high or critical risk — above the industry benchmark of 15–20%.\n\n**Priority:** The Russia/Ukraine cluster should be removed from active supplier status and replaced. The Taiwan semiconductor exposure requires an immediate dual-sourcing program. These two actions alone would reduce spend-at-risk by an estimated $65–70M.")
        ]

        for role, content in demo_messages:
            cur.execute("""
                INSERT INTO ai_messages (message_id, conversation_id, role, content, created_at)
                VALUES (%s, %s, %s, %s, NOW())
            """, (str(uuid.uuid4()), conv_id, role, content))

        print("\n  ✓ Pre-seeded Copilot demo conversation")

    # ─────────────────────────────────────────────────────────────────
    # COMMIT
    # ─────────────────────────────────────────────────────────────────
    conn.commit()
    cur.close()
    conn.close()

    print("\n" + "="*60)
    print("  ✅ Demo scenario seeding complete!")
    print("="*60)
    print("""
WHAT WAS CREATED:
  • Crisis Cluster:        RU/UA suppliers → Critical (89%+ risk)
  • Semiconductor Crunch:  TW suppliers    → Critical (single-source)
  • Recovery Arc:          BD suppliers    → Medium (Improving trend)
  • Early Warning Stars:   2 suppliers     → 87%+ alert probability
  • Demo user passwords:   All → ProcureMind2024!
  • Copilot conversation:  Pre-seeded portfolio briefing

DEMO NARRATIVE:
  → Dashboard shows critical suppliers with massive spend at risk
  → Drill into TW supplier: SHAP shows single-source + capacity stress
  → Alerts page: 2 open alerts with 87%+ probability
  → Simulator: run SupplierFailure on China → see escalation
  → Copilot: pre-seeded conversation ready to show
""")

if __name__ == "__main__":
    run()