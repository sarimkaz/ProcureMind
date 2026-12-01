"""
ProcureMind AI — Synthetic Data Generation Script
===================================================
Generates realistic enterprise procurement data for:
  - 7,500 suppliers across 35 countries and 10 industries
  - ~360,000 monthly performance records (48 months: Jan 2021 – Dec 2024)
  - Supplier dependencies, risk events, geopolitical events, early warning signals

Design Principles:
  1. Causal realism: metrics are correlated, not independent random draws
  2. Lifecycle arcs: suppliers improve, degrade, shock-recover over time
  3. Country-industry covariance: China electronics suppliers behave differently
     from German automotive suppliers
  4. Seasonal patterns: Q4 delivery stress, monsoon disruption, etc.
  5. Power-law spend distribution: a few suppliers dominate spend

Run time: ~3-5 minutes on a standard laptop.
Output: CSV files in ./output/ ready for PostgreSQL COPY import.

Usage:
    pip install pandas numpy scipy faker tqdm psycopg2-binary
    python generate_data.py

    # To also push directly to PostgreSQL:
    python generate_data.py --db-push \
        --host localhost --port 5432 \
        --db procuremind --user postgres --password yourpassword
"""

import os
import sys
import argparse
import random
import math
import uuid
import json
from datetime import date, timedelta, datetime
from typing import List, Dict, Tuple, Optional

import numpy as np
import pandas as pd
from scipy.stats import truncnorm, beta as scipy_beta
from faker import Faker
from tqdm import tqdm

# Optional: psycopg2 for direct DB push
try:
    import psycopg2
    import psycopg2.extras
    HAS_PSYCOPG2 = True
except ImportError:
    HAS_PSYCOPG2 = False

# ============================================================
# CONFIGURATION
# ============================================================

RANDOM_SEED = 42
np.random.seed(RANDOM_SEED)
random.seed(RANDOM_SEED)
fake = Faker()
Faker.seed(RANDOM_SEED)

OUTPUT_DIR = "./output"
os.makedirs(OUTPUT_DIR, exist_ok=True)

# Dataset scale
N_SUPPLIERS = 7_500
START_DATE = date(2021, 1, 1)
END_DATE = date(2024, 12, 31)

# Generate list of (year, month) periods
ALL_PERIODS = []
d = START_DATE
while d <= END_DATE:
    ALL_PERIODS.append((d.year, d.month))
    if d.month == 12:
        d = date(d.year + 1, 1, 1)
    else:
        d = date(d.year, d.month + 1, 1)

N_PERIODS = len(ALL_PERIODS)  # Should be 48

print(f"Generating {N_SUPPLIERS:,} suppliers × {N_PERIODS} months = {N_SUPPLIERS * N_PERIODS:,} performance records")

# ============================================================
# COUNTRY REFERENCE DATA
# Realistic risk scores loosely based on World Bank / Fragile States Index
# ============================================================

COUNTRIES = [
    # (code, name, region, sub_region, base_risk, political_stability, logistics_index, corruption_index, gdp_growth, currency_volatility, trade_openness, sanctions, tariff_flag)
    ("CN", "China",              "Asia",          "East Asia",       0.45, 0.50, 0.72, 0.58, 0.055, 0.30, 0.82, False, True),
    ("IN", "India",              "Asia",          "South Asia",      0.42, 0.55, 0.63, 0.52, 0.065, 0.35, 0.55, False, False),
    ("US", "United States",      "Americas",      "North America",   0.12, 0.88, 0.95, 0.15, 0.025, 0.08, 0.90, False, False),
    ("DE", "Germany",            "Europe",        "Western Europe",  0.10, 0.92, 0.97, 0.10, 0.012, 0.06, 0.95, False, False),
    ("JP", "Japan",              "Asia",          "East Asia",       0.13, 0.90, 0.92, 0.20, 0.008, 0.15, 0.88, False, False),
    ("KR", "South Korea",        "Asia",          "East Asia",       0.18, 0.82, 0.88, 0.35, 0.030, 0.20, 0.85, False, False),
    ("TW", "Taiwan",             "Asia",          "East Asia",       0.30, 0.65, 0.85, 0.30, 0.030, 0.25, 0.90, False, False),
    ("VN", "Vietnam",            "Asia",          "Southeast Asia",  0.38, 0.62, 0.62, 0.55, 0.068, 0.40, 0.78, False, False),
    ("TH", "Thailand",           "Asia",          "Southeast Asia",  0.35, 0.58, 0.68, 0.48, 0.038, 0.38, 0.75, False, False),
    ("MY", "Malaysia",           "Asia",          "Southeast Asia",  0.28, 0.70, 0.75, 0.40, 0.045, 0.32, 0.80, False, False),
    ("ID", "Indonesia",          "Asia",          "Southeast Asia",  0.40, 0.60, 0.60, 0.55, 0.052, 0.42, 0.65, False, False),
    ("PK", "Pakistan",           "Asia",          "South Asia",      0.72, 0.28, 0.42, 0.75, 0.020, 0.70, 0.35, False, False),
    ("BD", "Bangladesh",         "Asia",          "South Asia",      0.62, 0.40, 0.52, 0.68, 0.065, 0.58, 0.60, False, False),
    ("MX", "Mexico",             "Americas",      "Central America", 0.52, 0.42, 0.65, 0.68, 0.022, 0.48, 0.72, False, False),
    ("BR", "Brazil",             "Americas",      "South America",   0.48, 0.52, 0.62, 0.60, 0.018, 0.45, 0.58, False, False),
    ("GB", "United Kingdom",     "Europe",        "Western Europe",  0.15, 0.85, 0.93, 0.18, 0.010, 0.12, 0.88, False, False),
    ("FR", "France",             "Europe",        "Western Europe",  0.14, 0.80, 0.92, 0.22, 0.015, 0.10, 0.88, False, False),
    ("IT", "Italy",              "Europe",        "Southern Europe", 0.22, 0.72, 0.88, 0.38, 0.008, 0.18, 0.82, False, False),
    ("ES", "Spain",              "Europe",        "Southern Europe", 0.20, 0.75, 0.88, 0.32, 0.012, 0.15, 0.82, False, False),
    ("PL", "Poland",             "Europe",        "Eastern Europe",  0.22, 0.72, 0.82, 0.40, 0.028, 0.22, 0.80, False, False),
    ("TR", "Turkey",             "Europe",        "Eastern Europe",  0.58, 0.38, 0.68, 0.62, 0.040, 0.75, 0.62, False, False),
    ("RU", "Russia",             "Europe",        "Eastern Europe",  0.88, 0.12, 0.60, 0.80, -0.020, 0.92, 0.45, True,  True),
    ("UA", "Ukraine",            "Europe",        "Eastern Europe",  0.95, 0.05, 0.45, 0.72, -0.300, 0.95, 0.30, False, False),
    ("ZA", "South Africa",       "Africa",        "Southern Africa", 0.55, 0.45, 0.62, 0.60, 0.012, 0.52, 0.60, False, False),
    ("NG", "Nigeria",            "Africa",        "West Africa",     0.78, 0.22, 0.38, 0.85, 0.025, 0.80, 0.35, False, False),
    ("EG", "Egypt",              "Africa",        "North Africa",    0.62, 0.40, 0.55, 0.68, 0.035, 0.65, 0.48, False, False),
    ("SA", "Saudi Arabia",       "Middle East",   "Gulf",            0.35, 0.60, 0.72, 0.45, 0.025, 0.35, 0.70, False, False),
    ("AE", "United Arab Emirates","Middle East",  "Gulf",            0.20, 0.78, 0.90, 0.28, 0.030, 0.20, 0.88, False, False),
    ("IR", "Iran",               "Middle East",   "Middle East",     0.92, 0.08, 0.38, 0.88, 0.020, 0.90, 0.22, True,  True),
    ("CA", "Canada",             "Americas",      "North America",   0.10, 0.92, 0.95, 0.10, 0.022, 0.08, 0.90, False, False),
    ("AU", "Australia",          "Oceania",       "Oceania",         0.10, 0.92, 0.95, 0.12, 0.020, 0.08, 0.88, False, False),
    ("SG", "Singapore",          "Asia",          "Southeast Asia",  0.08, 0.95, 0.98, 0.05, 0.030, 0.05, 0.98, False, False),
    ("HK", "Hong Kong",          "Asia",          "East Asia",       0.30, 0.60, 0.90, 0.20, 0.010, 0.20, 0.95, False, False),
    ("NL", "Netherlands",        "Europe",        "Western Europe",  0.10, 0.92, 0.97, 0.12, 0.018, 0.08, 0.95, False, False),
    ("SE", "Sweden",             "Europe",        "Northern Europe", 0.08, 0.95, 0.96, 0.08, 0.018, 0.08, 0.92, False, False),
]

# ============================================================
# INDUSTRY REFERENCE DATA
# ============================================================

INDUSTRIES = [
    "Electronics",
    "Automotive",
    "Pharmaceuticals",
    "Textiles",
    "Food & Beverage",
    "Chemicals",
    "Machinery",
    "Logistics",
    "Raw Materials",
    "Software & IT",
]

# Industry-country affinity weights
# Higher = more likely to find suppliers of this industry in this country
INDUSTRY_COUNTRY_WEIGHTS = {
    "Electronics":      {"CN": 5, "TW": 4, "KR": 4, "JP": 3, "VN": 3, "MY": 2, "US": 2, "DE": 1},
    "Automotive":       {"DE": 5, "JP": 4, "KR": 3, "US": 3, "MX": 3, "CN": 2, "IN": 2, "CZ": 1},
    "Pharmaceuticals":  {"IN": 5, "CN": 4, "DE": 3, "US": 3, "CH": 2, "IT": 2, "FR": 2},
    "Textiles":         {"CN": 5, "BD": 5, "IN": 4, "VN": 4, "TH": 3, "PK": 3, "TR": 2},
    "Food & Beverage":  {"BR": 4, "IN": 3, "CN": 3, "US": 2, "AU": 2, "MX": 2, "FR": 2},
    "Chemicals":        {"CN": 5, "DE": 4, "US": 3, "IN": 3, "SA": 2, "NL": 2},
    "Machinery":        {"DE": 5, "JP": 4, "CN": 4, "US": 3, "IT": 3, "KR": 2},
    "Logistics":        {"SG": 4, "AE": 3, "NL": 3, "US": 3, "CN": 2, "HK": 3},
    "Raw Materials":    {"AU": 5, "BR": 5, "ZA": 4, "CN": 3, "IN": 3, "NG": 2, "SA": 2},
    "Software & IT":    {"IN": 5, "US": 5, "DE": 3, "CN": 3, "PL": 2, "GB": 2, "UA": 2},
}

# Base risk profiles per industry (baseline defect/delay rates)
INDUSTRY_RISK_PROFILES = {
    #                    base_delay  delay_std  base_defect  defect_std  base_lead_days
    "Electronics":      (0.08,       0.06,      0.03,        0.02,       35),
    "Automotive":       (0.07,       0.05,      0.02,        0.015,      28),
    "Pharmaceuticals":  (0.05,       0.04,      0.01,        0.008,      21),
    "Textiles":         (0.12,       0.08,      0.05,        0.04,       45),
    "Food & Beverage":  (0.10,       0.07,      0.04,        0.03,       14),
    "Chemicals":        (0.06,       0.05,      0.02,        0.015,      21),
    "Machinery":        (0.09,       0.07,      0.03,        0.025,      42),
    "Logistics":        (0.15,       0.10,      0.02,        0.015,      7),
    "Raw Materials":    (0.11,       0.08,      0.04,        0.03,       30),
    "Software & IT":    (0.04,       0.03,      0.01,        0.008,      3),
}

# Categories per industry
INDUSTRY_CATEGORIES = {
    "Electronics":      ["Semiconductors", "PCBs", "Displays", "Batteries", "Connectors", "Sensors"],
    "Automotive":       ["Engine Components", "Transmission", "Brakes", "Interior", "Electronics", "Body Parts"],
    "Pharmaceuticals":  ["Active Ingredients", "Excipients", "Packaging", "Lab Equipment", "Reagents"],
    "Textiles":         ["Cotton Yarn", "Synthetic Fabric", "Dye & Chemicals", "Zippers & Trims", "Finished Garments"],
    "Food & Beverage":  ["Raw Ingredients", "Packaging", "Flavoring", "Preservatives", "Dairy", "Grain"],
    "Chemicals":        ["Industrial Solvents", "Polymers", "Specialty Chemicals", "Adhesives", "Coatings"],
    "Machinery":        ["Precision Parts", "Hydraulics", "Motors", "Control Systems", "Fasteners"],
    "Logistics":        ["Freight", "Warehousing", "Last Mile", "Cold Chain", "Customs Brokerage"],
    "Raw Materials":    ["Iron Ore", "Copper", "Lithium", "Rare Earth", "Timber", "Coal"],
    "Software & IT":    ["Cloud Services", "SaaS Licenses", "IT Support", "Cybersecurity", "Hardware"],
}

# ============================================================
# SUPPLIER LIFECYCLE TYPES
# Every supplier follows one of these arcs over 48 months
# ============================================================

LIFECYCLE_TYPES = {
    # name: (weight, description)
    "StableGood":           (0.35, "Consistently good performance, minor noise"),
    "StableMediocre":       (0.20, "Consistently mediocre, low variability"),
    "GradualDeterioration": (0.12, "Starts good, gradually worsens over 3 years"),
    "GradualImprovement":   (0.08, "Starts poor, gradually improves"),
    "ShockRecovery":        (0.10, "Good, then sudden shock, then recovery"),
    "ShockNoRecovery":      (0.05, "Good, then sudden shock, stays bad (high risk)"),
    "HighVariability":      (0.05, "Volatile, unpredictable performance"),
    "CriticalCollapse":     (0.03, "Starts good, collapses completely by month 36+"),
    "SeasonalStressed":     (0.02, "Consistently stressed in Q4 and monsoon months"),
}

LIFECYCLE_NAMES = list(LIFECYCLE_TYPES.keys())
LIFECYCLE_WEIGHTS = [v[0] for v in LIFECYCLE_TYPES.values()]

# ============================================================
# SEASONAL FACTORS
# Multiplicative factors on delay_rate by month
# ============================================================

SEASONAL_DELAY_MULTIPLIER = {
    1: 1.0,   # Jan: normal
    2: 1.05,  # Feb: Chinese New Year disruption
    3: 0.95,  # Mar: post-CNY recovery
    4: 0.90,  # Apr: Q1 catch-up
    5: 0.90,  # May: stable
    6: 1.05,  # Jun: monsoon starts in South Asia
    7: 1.10,  # Jul: monsoon peak, summer shutdowns in Europe
    8: 1.15,  # Aug: peak monsoon, European factory closures
    9: 1.05,  # Sep: pre-Q4 rush begins
    10: 1.20, # Oct: Q4 pre-season surge, capacity stress
    11: 1.35, # Nov: Black Friday / peak season, maximum stress
    12: 1.25, # Dec: holiday season, port congestion
}

# ============================================================
# HELPER FUNCTIONS
# ============================================================

def clamp(value: float, lo: float = 0.0, hi: float = 1.0) -> float:
    """Clamp a float between lo and hi."""
    return max(lo, min(hi, value))

def truncated_normal(mean: float, std: float, lo: float = 0.0, hi: float = 1.0) -> float:
    """Draw from a truncated normal distribution."""
    a, b = (lo - mean) / (std + 1e-9), (hi - mean) / (std + 1e-9)
    return float(truncnorm.rvs(a, b, loc=mean, scale=std))

def get_country_df(countries_data: List[tuple]) -> pd.DataFrame:
    cols = [
        "country_code", "country_name", "region", "sub_region",
        "base_risk_score", "political_stability", "logistics_index",
        "corruption_index", "gdp_growth_rate", "currency_volatility",
        "trade_openness", "active_sanctions", "active_tariff_flag"
    ]
    return pd.DataFrame(countries_data, columns=cols)

def weighted_country_sample(industry: str, country_codes: List[str]) -> str:
    """Sample a country for a given industry using affinity weights."""
    weights_map = INDUSTRY_COUNTRY_WEIGHTS.get(industry, {})
    weights = [weights_map.get(c, 0.5) for c in country_codes]
    total = sum(weights)
    probs = [w / total for w in weights]
    return np.random.choice(country_codes, p=probs)

def get_lifecycle_degradation_factor(lifecycle: str, period_index: int, n_periods: int) -> float:
    """
    Returns a multiplier (1.0 = no change) applied to the supplier's base
    delay/defect rates for a given period.
    period_index: 0 to n_periods-1
    """
    progress = period_index / (n_periods - 1)  # 0.0 to 1.0

    if lifecycle == "StableGood":
        return 1.0 + np.random.normal(0, 0.02)

    elif lifecycle == "StableMediocre":
        return 1.0 + np.random.normal(0, 0.05)

    elif lifecycle == "GradualDeterioration":
        # Linearly worsens from 1.0 to 2.5 over the full period
        trend = 1.0 + 1.5 * progress
        return trend + np.random.normal(0, 0.05)

    elif lifecycle == "GradualImprovement":
        # Improves from 2.0 to 0.8
        trend = 2.0 - 1.2 * progress
        return max(0.5, trend + np.random.normal(0, 0.05))

    elif lifecycle == "ShockRecovery":
        # Shock happens around period 18-24, recovers by period 36
        shock_start = int(n_periods * 0.38)
        shock_peak = shock_start + 4
        recovery_end = shock_peak + 12
        if period_index < shock_start:
            return 1.0 + np.random.normal(0, 0.02)
        elif period_index <= shock_peak:
            # Ramp up to peak shock
            shock_progress = (period_index - shock_start) / 4
            return 1.0 + 2.5 * shock_progress + np.random.normal(0, 0.1)
        elif period_index <= recovery_end:
            # Gradual recovery
            recovery_progress = (period_index - shock_peak) / 12
            return max(1.0, 3.5 - 2.5 * recovery_progress + np.random.normal(0, 0.08))
        else:
            return 1.0 + np.random.normal(0, 0.03)

    elif lifecycle == "ShockNoRecovery":
        shock_start = int(n_periods * 0.40)
        if period_index < shock_start:
            return 1.0 + np.random.normal(0, 0.02)
        else:
            # Stays bad — gradually worsens further
            post_shock_progress = (period_index - shock_start) / (n_periods - shock_start)
            return 2.5 + 1.0 * post_shock_progress + np.random.normal(0, 0.15)

    elif lifecycle == "HighVariability":
        # Random walk with mean reversion
        return max(0.5, 1.0 + np.random.normal(0, 0.4))

    elif lifecycle == "CriticalCollapse":
        # Good until month 30, then accelerating collapse
        collapse_start = int(n_periods * 0.62)
        if period_index < collapse_start:
            return 1.0 + np.random.normal(0, 0.03)
        else:
            collapse_progress = (period_index - collapse_start) / (n_periods - collapse_start)
            return 1.0 + 4.0 * (collapse_progress ** 1.5) + np.random.normal(0, 0.2)

    elif lifecycle == "SeasonalStressed":
        # Gets extra penalty in peak months (handled by seasonal multiplier externally)
        return 1.0 + np.random.normal(0, 0.03)

    return 1.0

# ============================================================
# STEP 1: GENERATE COUNTRIES TABLE
# ============================================================

def generate_countries() -> pd.DataFrame:
    print("\n[1/7] Generating countries reference data...")
    df = get_country_df(COUNTRIES)
    df["created_at"] = datetime.now().isoformat()
    df["updated_at"] = datetime.now().isoformat()
    print(f"  ✓ {len(df)} countries generated")
    return df

# ============================================================
# STEP 2: GENERATE SUPPLIERS
# ============================================================

def generate_suppliers(countries_df: pd.DataFrame) -> pd.DataFrame:
    print("\n[2/7] Generating suppliers...")

    country_codes = countries_df["country_code"].tolist()
    records = []

    # Tier distribution: 15% Tier1, 35% Tier2, 50% Tier3
    tier_choices = (
        ["Tier1"] * int(N_SUPPLIERS * 0.15) +
        ["Tier2"] * int(N_SUPPLIERS * 0.35) +
        ["Tier3"] * (N_SUPPLIERS - int(N_SUPPLIERS * 0.15) - int(N_SUPPLIERS * 0.35))
    )
    random.shuffle(tier_choices)

    # Industry distribution (slightly uneven — realistic)
    industry_probs = [0.18, 0.15, 0.10, 0.12, 0.08, 0.08, 0.10, 0.07, 0.07, 0.05]
    industry_choices = np.random.choice(INDUSTRIES, size=N_SUPPLIERS, p=industry_probs).tolist()

    # Annual spend follows a power law (Pareto 80/20)
    # Top 20% of suppliers account for 80% of spend
    pareto_shape = 1.5
    raw_spend = np.random.pareto(pareto_shape, N_SUPPLIERS) + 1
    raw_spend = raw_spend / raw_spend.max()
    # Scale to realistic range: $50K to $50M
    spend_usd = 50_000 + raw_spend * 49_950_000

    for i in tqdm(range(N_SUPPLIERS), desc="  Suppliers", ncols=80):
        supplier_id = str(uuid.uuid4())
        supplier_code = f"SUP-{i+1:05d}"
        industry = industry_choices[i]
        tier = tier_choices[i]
        country_code = weighted_country_sample(industry, country_codes)
        country_row = countries_df[countries_df["country_code"] == country_code].iloc[0]

        # Registration date: between 5 and 25 years ago
        years_ago = random.randint(1, 25)
        reg_date = date(2024, 12, 31) - timedelta(days=years_ago * 365 + random.randint(0, 364))
        reg_date = max(reg_date, date(2000, 1, 1))

        contract_start = reg_date + timedelta(days=random.randint(30, 180))
        # Contract expiry: some have expired, some ongoing
        contract_expiry = None
        if random.random() < 0.75:
            contract_expiry = contract_start + timedelta(days=random.randint(365, 1825))

        # Strategic classification
        is_tier1 = (tier == "Tier1")
        is_single_source = is_tier1 and (random.random() < 0.30)  # 30% of Tier1 are single-source
        is_strategic = is_tier1 or (tier == "Tier2" and random.random() < 0.15)

        # Dependency score: Tier1 single-source suppliers have highest dependency
        if is_single_source:
            dep_score = truncated_normal(0.85, 0.10, 0.60, 1.0)
        elif is_tier1:
            dep_score = truncated_normal(0.65, 0.12, 0.40, 0.90)
        elif tier == "Tier2":
            dep_score = truncated_normal(0.40, 0.12, 0.15, 0.70)
        else:
            dep_score = truncated_normal(0.15, 0.10, 0.02, 0.45)

        # Lead time: varies by industry and country logistics
        base_lead = INDUSTRY_RISK_PROFILES[industry][4]
        logistics_quality = float(country_row["logistics_index"])
        lead_time = max(1.0, base_lead * (1.0 + (1.0 - logistics_quality) * 0.5) + np.random.normal(0, 5))

        category = random.choice(INDUSTRY_CATEGORIES[industry])
        sub_categories = INDUSTRY_CATEGORIES[industry]
        sub_cat = random.choice([c for c in sub_categories if c != category]) if len(sub_categories) > 1 else None

        certifications = []
        if random.random() < 0.7: certifications.append("ISO9001")
        if random.random() < 0.4: certifications.append("ISO14001")
        if random.random() < 0.2: certifications.append("ISO45001")
        if industry == "Pharmaceuticals" and random.random() < 0.6: certifications.append("GMP")
        if industry == "Food & Beverage" and random.random() < 0.5: certifications.append("HACCP")

        num_employees = None
        if random.random() < 0.7:
            if tier == "Tier1":
                num_employees = random.randint(500, 50000)
            elif tier == "Tier2":
                num_employees = random.randint(50, 5000)
            else:
                num_employees = random.randint(10, 500)

        founded_year = None
        if random.random() < 0.6:
            founded_year = random.randint(1975, 2020)

        records.append({
            "supplier_id": supplier_id,
            "supplier_name": fake.company() + " " + random.choice(["Ltd", "Inc", "GmbH", "Co.", "S.A.", "Pvt Ltd", "Corp"]),
            "supplier_code": supplier_code,
            "country_code": country_code,
            "industry": industry,
            "tier": tier,
            "registration_date": reg_date.isoformat(),
            "contract_start_date": contract_start.isoformat(),
            "contract_expiry_date": contract_expiry.isoformat() if contract_expiry else None,
            "is_active": True,
            "annual_spend_usd": round(spend_usd[i], 2),
            "contract_value_usd": round(spend_usd[i] * random.uniform(0.8, 3.0), 2),
            "payment_terms_days": random.choice([15, 30, 45, 60, 90]),
            "primary_category": category,
            "sub_category": sub_cat,
            "certifications": "{" + ",".join(certifications) + "}" if certifications else "{}",
            "num_employees": num_employees,
            "founded_year": founded_year,
            "is_single_source": is_single_source,
            "is_strategic": is_strategic,
            "dependency_score": round(dep_score, 4),
            "lead_time_days_avg": round(lead_time, 2),
            "min_order_quantity": random.randint(1, 1000) if random.random() < 0.6 else None,
            "warehouse_country_code": country_code,
            "primary_contact_name": fake.name(),
            "primary_contact_email": fake.email(),
            "created_at": datetime.now().isoformat(),
            "updated_at": datetime.now().isoformat(),
        })

    df = pd.DataFrame(records)
    print(f"  ✓ {len(df):,} suppliers generated")
    print(f"    Tier1: {(df['tier']=='Tier1').sum()}, Tier2: {(df['tier']=='Tier2').sum()}, Tier3: {(df['tier']=='Tier3').sum()}")
    print(f"    Single-source: {df['is_single_source'].sum()}, Strategic: {df['is_strategic'].sum()}")
    return df

# ============================================================
# STEP 3: GENERATE SUPPLIER PERFORMANCE (largest table)
# ============================================================

def generate_performance(suppliers_df: pd.DataFrame, countries_df: pd.DataFrame) -> pd.DataFrame:
    print("\n[3/7] Generating supplier performance records (~360K rows)...")
    print("      This is the largest table. Estimated time: 2-4 minutes.")

    country_risk = countries_df.set_index("country_code")["base_risk_score"].to_dict()
    country_logistics = countries_df.set_index("country_code")["logistics_index"].to_dict()

    # Assign lifecycle type to each supplier (deterministic given seed)
    lifecycles = np.random.choice(
        LIFECYCLE_NAMES,
        size=len(suppliers_df),
        p=LIFECYCLE_WEIGHTS
    )

    all_records = []

    for idx, supplier in tqdm(suppliers_df.iterrows(), total=len(suppliers_df), desc="  Performance", ncols=80):
        sid = supplier["supplier_id"]
        industry = supplier["industry"]
        country = supplier["country_code"]
        lifecycle = lifecycles[idx]

        base_delay, delay_std, base_defect, defect_std, _ = INDUSTRY_RISK_PROFILES[industry]
        c_risk = country_risk.get(country, 0.4)
        c_logistics = country_logistics.get(country, 0.7)

        # Country risk amplifies baseline by up to 50%
        country_delay_multiplier = 1.0 + (c_risk * 0.5)
        # Poor logistics increases lead time variance
        logistics_lead_variance = (1.0 - c_logistics) * 0.3

        # Base lead time for this supplier
        base_lead = float(supplier["lead_time_days_avg"])
        contracted_lead = base_lead * random.uniform(0.85, 1.05)

        for period_idx, (year, month) in enumerate(ALL_PERIODS):
            perf_id = str(uuid.uuid4())

            # Lifecycle degradation factor
            degradation = get_lifecycle_degradation_factor(lifecycle, period_idx, N_PERIODS)
            degradation = clamp(degradation, 0.3, 6.0)

            # Seasonal factor
            seasonal = SEASONAL_DELAY_MULTIPLIER[month]

            # Extra seasonal effect for monsoon-affected countries in Jun-Sep
            if country in ("IN", "BD", "PK", "TH", "VN", "ID", "MY") and month in (6, 7, 8, 9):
                seasonal *= 1.2

            # Chinese New Year: Feb disruption for CN, TW, HK, SG suppliers
            if country in ("CN", "TW", "HK", "SG") and month == 2:
                seasonal *= 1.3

            # Effective delay rate
            effective_delay_mean = clamp(base_delay * country_delay_multiplier * degradation * seasonal, 0.001, 0.95)
            delay_rate = clamp(truncated_normal(effective_delay_mean, delay_std * degradation, 0.0, 0.99), 0.0, 0.99)

            # Defect rate is correlated with delay rate (both driven by capacity stress)
            defect_correlation_noise = np.random.normal(0, 0.01)
            effective_defect_mean = clamp(base_defect * degradation * (1 + delay_rate * 0.5) + defect_correlation_noise, 0.001, 0.5)
            defect_rate = clamp(truncated_normal(effective_defect_mean, defect_std * degradation, 0.0, 0.5), 0.0, 0.5)

            # Order volumes
            if supplier["tier"] == "Tier1":
                total_orders = random.randint(40, 200)
            elif supplier["tier"] == "Tier2":
                total_orders = random.randint(10, 80)
            else:
                total_orders = random.randint(2, 30)

            late_deliveries = round(delay_rate * total_orders)
            on_time_deliveries = total_orders - late_deliveries
            avg_delay_days = max(0.0, np.random.exponential(3) * degradation) if late_deliveries > 0 else 0.0

            # Units
            total_units = total_orders * random.randint(50, 5000)
            defective_units = round(defect_rate * total_units)

            # Quality score: composite
            quality_score = clamp(1.0 - (defect_rate * 0.6 + delay_rate * 0.2 + (1 - float(supplier["dependency_score"])) * 0.05), 0.1, 1.0)

            # Spend for this month
            annual_spend = float(supplier["annual_spend_usd"])
            # Monthly spend has some variance and seasonal peaks
            monthly_spend_base = annual_spend / 12
            spend_seasonal = 1.0 + (SEASONAL_DELAY_MULTIPLIER[month] - 1.0) * 0.5  # spend peaks track delay peaks
            monthly_spend = max(0, np.random.normal(monthly_spend_base * spend_seasonal, monthly_spend_base * 0.15))

            # Lead time this month
            lead_time_variance_factor = logistics_lead_variance * degradation
            actual_lead = max(1.0, np.random.normal(base_lead * (1 + lead_time_variance_factor * degradation), base_lead * 0.15))

            # Invoice accuracy (deteriorates with degradation)
            invoice_accuracy = clamp(truncated_normal(0.96 - degradation * 0.02, 0.02, 0.5, 1.0), 0.5, 1.0)

            # Price variance (can be positive or negative)
            price_variance = np.random.normal(0, 0.03 * degradation)

            # Response time (hours): poor suppliers respond slowly
            response_hours = max(1.0, np.random.exponential(24 * degradation))

            # Compliance score
            compliance = clamp(truncated_normal(0.92 - degradation * 0.05, 0.05, 0.3, 1.0), 0.3, 1.0)

            # Capacity utilization (high degradation = overloaded)
            capacity_util = clamp(truncated_normal(0.6 + degradation * 0.08, 0.1, 0.2, 1.0), 0.2, 1.0)

            # Composite performance score
            composite = clamp(
                0.30 * (1 - delay_rate)
                + 0.25 * quality_score
                + 0.15 * (1 - defect_rate * 5)  # defect rate penalized heavily
                + 0.10 * invoice_accuracy
                + 0.10 * compliance
                + 0.10 * (1 - capacity_util * 0.5),
                0.0, 1.0
            )

            # Audit: random 10% of months have an audit
            audit_passed = None
            if random.random() < 0.10:
                # High-degradation suppliers more likely to fail audit
                audit_pass_prob = clamp(0.95 - degradation * 0.15, 0.05, 0.99)
                audit_passed = (random.random() < audit_pass_prob)

            all_records.append({
                "performance_id": perf_id,
                "supplier_id": sid,
                "period_year": year,
                "period_month": month,
                "total_orders": total_orders,
                "on_time_deliveries": on_time_deliveries,
                "late_deliveries": late_deliveries,
                "delay_rate": round(delay_rate, 5),
                "avg_delay_days": round(avg_delay_days, 2),
                "total_units_received": total_units,
                "defective_units": defective_units,
                "defect_rate": round(defect_rate, 5),
                "quality_score": round(quality_score, 4),
                "spend_usd": round(monthly_spend, 2),
                "invoice_accuracy_rate": round(invoice_accuracy, 5),
                "price_variance_pct": round(price_variance, 4),
                "actual_lead_time_days": round(actual_lead, 2),
                "contracted_lead_time": round(contracted_lead, 2),
                "response_time_hours": round(response_hours, 2),
                "compliance_score": round(compliance, 4),
                "audit_passed": audit_passed,
                "capacity_utilization": round(capacity_util, 4),
                "composite_performance_score": round(composite, 4),
                "created_at": datetime.now().isoformat(),
            })

    df = pd.DataFrame(all_records)
    print(f"  ✓ {len(df):,} performance records generated")
    return df

# ============================================================
# STEP 4: GENERATE RISK EVENTS
# ============================================================

def generate_risk_events(suppliers_df: pd.DataFrame, performance_df: pd.DataFrame) -> pd.DataFrame:
    print("\n[4/7] Generating risk events...")

    # Identify high-stress periods per supplier (high delay_rate months)
    high_stress = performance_df[performance_df["delay_rate"] > 0.40][["supplier_id", "period_year", "period_month"]]

    event_types = [
        ("DeliveryFailure", "Critical"),
        ("QualityRecall", "High"),
        ("FinancialDistress", "Critical"),
        ("NaturalDisaster", "High"),
        ("ComplianceViolation", "Medium"),
        ("KeyPersonnelLoss", "Medium"),
        ("CyberIncident", "High"),
        ("PortDisruption", "High"),
        ("CapacityExhaustion", "Medium"),
        ("RegulatorySanction", "Critical"),
    ]

    records = []
    # Generate events for ~25% of high-stress months
    for _, row in high_stress.sample(frac=0.25, random_state=RANDOM_SEED).iterrows():
        event_type, severity = random.choice(event_types)
        event_date = date(row["period_year"], row["period_month"], random.randint(1, 28))

        impact = truncated_normal(
            {"Critical": 0.75, "High": 0.55, "Medium": 0.35}[severity],
            0.10, 0.10, 1.0
        )

        financial_impact = None
        if random.random() < 0.6:
            financial_impact = round(random.uniform(10_000, 5_000_000), 2)

        resolution_date = None
        is_resolved = False
        if random.random() < 0.7:
            is_resolved = True
            resolution_date = (event_date + timedelta(days=random.randint(7, 120))).isoformat()

        records.append({
            "event_id": str(uuid.uuid4()),
            "supplier_id": row["supplier_id"],
            "event_date": event_date.isoformat(),
            "event_type": event_type,
            "severity": severity,
            "impact_score": round(impact, 4),
            "description": f"{event_type} event detected during period {row['period_year']}-{row['period_month']:02d}. "
                           f"Supplier performance metrics showed significant deviation from baseline.",
            "financial_impact_usd": financial_impact,
            "resolution_date": resolution_date,
            "is_resolved": is_resolved,
            "linked_geopolitical_event_id": None,
            "created_at": datetime.now().isoformat(),
        })

    df = pd.DataFrame(records)
    print(f"  ✓ {len(df):,} risk events generated")
    return df

# ============================================================
# STEP 5: GENERATE GEOPOLITICAL EVENTS
# ============================================================

def generate_geopolitical_events() -> pd.DataFrame:
    print("\n[5/7] Generating geopolitical events...")

    events = [
        {
            "geo_event_id": str(uuid.uuid4()),
            "event_name": "US-China Tariff Escalation 2021",
            "event_type": "Tariff",
            "affected_countries": "{CN,HK,TW}",
            "start_date": "2021-03-01",
            "end_date": None,
            "is_active": True,
            "risk_score_delta": 0.12,
            "affected_industries": "{Electronics,Machinery,Chemicals}",
            "tariff_rate_pct": 25.0,
            "description": "US maintained and expanded tariffs on Chinese goods affecting multiple industrial categories.",
            "source_url": None,
            "created_at": datetime.now().isoformat(),
            "updated_at": datetime.now().isoformat(),
        },
        {
            "geo_event_id": str(uuid.uuid4()),
            "event_name": "Russia-Ukraine War Supply Disruption",
            "event_type": "WarConflict",
            "affected_countries": "{RU,UA,PL}",
            "start_date": "2022-02-24",
            "end_date": None,
            "is_active": True,
            "risk_score_delta": 0.40,
            "affected_industries": "{Raw Materials,Chemicals,Food & Beverage,Logistics}",
            "tariff_rate_pct": None,
            "description": "Russian invasion of Ukraine caused severe disruptions to wheat, steel, and chemical supply chains. Western sanctions imposed on Russia.",
            "source_url": None,
            "created_at": datetime.now().isoformat(),
            "updated_at": datetime.now().isoformat(),
        },
        {
            "geo_event_id": str(uuid.uuid4()),
            "event_name": "Suez Canal Blockage 2021",
            "event_type": "PortStrike",
            "affected_countries": "{EG,SA,AE,IN,CN,DE,GB}",
            "start_date": "2021-03-23",
            "end_date": "2021-03-29",
            "is_active": False,
            "risk_score_delta": 0.08,
            "affected_industries": None,
            "tariff_rate_pct": None,
            "description": "Ever Given container ship blocked Suez Canal for 6 days, delaying approximately $9.6B in goods daily.",
            "source_url": None,
            "created_at": datetime.now().isoformat(),
            "updated_at": datetime.now().isoformat(),
        },
        {
            "geo_event_id": str(uuid.uuid4()),
            "event_name": "Global Semiconductor Shortage 2021-2023",
            "event_type": "ExportRestriction",
            "affected_countries": "{TW,KR,US,JP}",
            "start_date": "2021-01-01",
            "end_date": "2023-06-01",
            "is_active": False,
            "risk_score_delta": 0.18,
            "affected_industries": "{Electronics,Automotive}",
            "tariff_rate_pct": None,
            "description": "Global semiconductor shortage impacted automotive and electronics industries. Lead times extended from 12 weeks to 52+ weeks.",
            "source_url": None,
            "created_at": datetime.now().isoformat(),
            "updated_at": datetime.now().isoformat(),
        },
        {
            "geo_event_id": str(uuid.uuid4()),
            "event_name": "Pakistan Economic Crisis 2022-2023",
            "event_type": "CurrencyCollapse",
            "affected_countries": "{PK}",
            "start_date": "2022-04-01",
            "end_date": "2023-12-31",
            "is_active": False,
            "risk_score_delta": 0.25,
            "affected_industries": "{Textiles}",
            "tariff_rate_pct": None,
            "description": "Pakistan experienced severe currency devaluation (PKR lost 50% vs USD), fuel shortages, and import restrictions severely impacting textile exporters.",
            "source_url": None,
            "created_at": datetime.now().isoformat(),
            "updated_at": datetime.now().isoformat(),
        },
        {
            "geo_event_id": str(uuid.uuid4()),
            "event_name": "EU Carbon Border Adjustment Mechanism",
            "event_type": "Tariff",
            "affected_countries": "{CN,IN,TR,UA,RU}",
            "start_date": "2023-10-01",
            "end_date": None,
            "is_active": True,
            "risk_score_delta": 0.06,
            "affected_industries": "{Chemicals,Raw Materials,Machinery}",
            "tariff_rate_pct": 8.5,
            "description": "EU CBAM requires carbon pricing on imports of carbon-intensive products, increasing costs for suppliers in high-emission countries.",
            "source_url": None,
            "created_at": datetime.now().isoformat(),
            "updated_at": datetime.now().isoformat(),
        },
        {
            "geo_event_id": str(uuid.uuid4()),
            "event_name": "Bangladesh Factory Safety Crisis",
            "event_type": "PoliticalInstability",
            "affected_countries": "{BD}",
            "start_date": "2021-07-01",
            "end_date": "2022-03-01",
            "is_active": False,
            "risk_score_delta": 0.15,
            "affected_industries": "{Textiles}",
            "tariff_rate_pct": None,
            "description": "Series of factory safety incidents and labor unrest in Bangladesh garment sector leading to temporary shutdowns and buyer scrutiny.",
            "source_url": None,
            "created_at": datetime.now().isoformat(),
            "updated_at": datetime.now().isoformat(),
        },
        {
            "geo_event_id": str(uuid.uuid4()),
            "event_name": "Red Sea Shipping Disruption 2024",
            "event_type": "PortStrike",
            "affected_countries": "{SA,AE,EG,IN,CN,DE,GB,NL}",
            "start_date": "2023-12-01",
            "end_date": None,
            "is_active": True,
            "risk_score_delta": 0.14,
            "affected_industries": None,
            "tariff_rate_pct": None,
            "description": "Houthi attacks on commercial vessels in Red Sea forcing shipping diversions around Cape of Good Hope, adding 10-14 days and 20-30% cost to Europe-Asia routes.",
            "source_url": None,
            "created_at": datetime.now().isoformat(),
            "updated_at": datetime.now().isoformat(),
        },
    ]

    df = pd.DataFrame(events)
    print(f"  ✓ {len(df)} geopolitical events generated")
    return df

# ============================================================
# STEP 6: GENERATE SUPPLIER DEPENDENCIES (graph edges)
# ============================================================

def generate_dependencies(suppliers_df: pd.DataFrame) -> pd.DataFrame:
    print("\n[6/7] Generating supplier dependency graph...")

    # Only Tier1 and Tier2 suppliers have sub-suppliers (Tier2 and Tier3 respectively)
    tier1_ids = suppliers_df[suppliers_df["tier"] == "Tier1"]["supplier_id"].tolist()
    tier2_ids = suppliers_df[suppliers_df["tier"] == "Tier2"]["supplier_id"].tolist()
    tier3_ids = suppliers_df[suppliers_df["tier"] == "Tier3"]["supplier_id"].tolist()

    records = []
    seen_pairs = set()

    def add_dependency(parent_id, child_id, strength_mean=0.5):
        key = (parent_id, child_id)
        if key in seen_pairs or parent_id == child_id:
            return
        seen_pairs.add(key)
        dep_type = random.choice(["SubSupplier", "SubSupplier", "SubSupplier", "SharedLogistics", "SharedRawMaterial"])
        records.append({
            "dependency_id": str(uuid.uuid4()),
            "parent_supplier_id": parent_id,
            "child_supplier_id": child_id,
            "dependency_type": dep_type,
            "dependency_strength": round(truncated_normal(strength_mean, 0.15, 0.1, 1.0), 4),
            "material_category": None,
            "annual_value_usd": round(random.uniform(10_000, 5_000_000), 2),
            "is_critical_path": (strength_mean > 0.6 and random.random() < 0.35),
            "created_at": datetime.now().isoformat(),
        })

    # Each Tier1 supplier depends on 2-8 Tier2 suppliers
    for t1_id in tqdm(tier1_ids, desc="  Dependencies T1→T2", ncols=80):
        n_deps = random.randint(2, 8)
        children = random.sample(tier2_ids, min(n_deps, len(tier2_ids)))
        for child in children:
            add_dependency(t1_id, child, strength_mean=0.6)

    # Each Tier2 supplier depends on 1-4 Tier3 suppliers
    for t2_id in random.sample(tier2_ids, min(1500, len(tier2_ids))):
        n_deps = random.randint(1, 4)
        children = random.sample(tier3_ids, min(n_deps, len(tier3_ids)))
        for child in children:
            add_dependency(t2_id, child, strength_mean=0.4)

    df = pd.DataFrame(records)
    print(f"  ✓ {len(df):,} dependency edges generated")
    return df

# ============================================================
# STEP 7: GENERATE COUNTRY RISK HISTORY (time-series)
# ============================================================

def generate_country_risk_history(countries_df: pd.DataFrame) -> pd.DataFrame:
    print("\n[7/7] Generating country risk history time-series...")

    records = []
    for _, country in countries_df.iterrows():
        base_risk = float(country["base_risk_score"])
        # Generate quarterly snapshots from 2021 Q1 to 2024 Q4
        for year in range(2021, 2025):
            for quarter in range(1, 5):
                month = quarter * 3
                rec_date = date(year, month, 1)

                # Add event-driven bumps
                risk_delta = 0.0
                if country["country_code"] in ("RU", "UA") and year >= 2022:
                    risk_delta += 0.30 if country["country_code"] == "UA" else 0.25
                if country["country_code"] == "PK" and year in (2022, 2023):
                    risk_delta += 0.20
                if country["country_code"] in ("CN", "TW") and year >= 2022:
                    risk_delta += 0.05  # Tech cold war escalation

                # Random quarterly noise
                noise = np.random.normal(0, 0.02)
                risk = clamp(base_risk + risk_delta + noise, 0.0, 1.0)

                records.append({
                    "history_id": str(uuid.uuid4()),
                    "country_code": country["country_code"],
                    "record_date": rec_date.isoformat(),
                    "risk_score": round(risk, 4),
                    "political_stability": round(clamp(float(country["political_stability"]) - risk_delta * 0.5 + np.random.normal(0, 0.02), 0, 1), 4),
                    "logistics_index": round(clamp(float(country["logistics_index"]) + np.random.normal(0, 0.01), 0, 1), 4),
                    "notes": None,
                })

    df = pd.DataFrame(records)
    print(f"  ✓ {len(df):,} country risk history records generated")
    return df

# ============================================================
# SAVE TO CSV
# ============================================================

def save_csv(df: pd.DataFrame, name: str):
    path = os.path.join(OUTPUT_DIR, f"{name}.csv")
    df.to_csv(path, index=False)
    print(f"  → Saved {name}.csv ({len(df):,} rows, {os.path.getsize(path)/1024/1024:.1f} MB)")
    return path

# ============================================================
# OPTIONAL: PUSH TO POSTGRESQL
# ============================================================

def push_to_postgres(dfs: dict, args):
    if not HAS_PSYCOPG2:
        print("\n[!] psycopg2 not installed. Run: pip install psycopg2-binary")
        return

    print(f"\n[DB] Connecting to PostgreSQL at {args.host}:{args.port}/{args.db}...")
    conn = psycopg2.connect(
        host=args.host, port=args.port,
        dbname=args.db, user=args.user, password=args.password
    )
    conn.autocommit = False

    table_order = [
        ("countries", dfs["countries"]),
        ("suppliers", dfs["suppliers"]),
        ("supplier_performance", dfs["performance"]),
        ("geopolitical_events", dfs["geopolitical_events"]),
        ("risk_events", dfs["risk_events"]),
        ("supplier_dependencies", dfs["dependencies"]),
        ("country_risk_history", dfs["country_risk_history"]),
    ]

    with conn.cursor() as cur:
        for table_name, df in table_order:
            print(f"  Inserting into {table_name} ({len(df):,} rows)...")
            # Use COPY for performance
            import io
            buffer = io.StringIO()
            df.to_csv(buffer, index=False, header=False, na_rep="\\N")
            buffer.seek(0)
            try:
                cur.copy_expert(
                    f"COPY {table_name} FROM STDIN WITH CSV NULL '\\N'",
                    buffer
                )
                conn.commit()
                print(f"    ✓ {table_name} inserted")
            except Exception as e:
                conn.rollback()
                print(f"    ✗ {table_name} FAILED: {e}")

    conn.close()
    print("[DB] Done.")

# ============================================================
# MAIN
# ============================================================

def main():
    parser = argparse.ArgumentParser(description="ProcureMind AI Data Generator")
    parser.add_argument("--db-push", action="store_true", help="Push data to PostgreSQL after generating")
    parser.add_argument("--host", default="localhost")
    parser.add_argument("--port", default=5432, type=int)
    parser.add_argument("--db", default="procuremind")
    parser.add_argument("--user", default="postgres")
    parser.add_argument("--password", default="")
    args = parser.parse_args()

    print("=" * 60)
    print("  ProcureMind AI — Synthetic Data Generator")
    print("=" * 60)

    # Generate all tables
    countries_df = generate_countries()
    suppliers_df = generate_suppliers(countries_df)
    performance_df = generate_performance(suppliers_df, countries_df)
    risk_events_df = generate_risk_events(suppliers_df, performance_df)
    geo_events_df = generate_geopolitical_events()
    dependencies_df = generate_dependencies(suppliers_df)
    country_risk_history_df = generate_country_risk_history(countries_df)

    # Save CSVs
    print("\n[Saving CSVs to ./output/]")
    save_csv(countries_df, "countries")
    save_csv(suppliers_df, "suppliers")
    save_csv(performance_df, "supplier_performance")
    save_csv(risk_events_df, "risk_events")
    save_csv(geo_events_df, "geopolitical_events")
    save_csv(dependencies_df, "supplier_dependencies")
    save_csv(country_risk_history_df, "country_risk_history")

    total_rows = (
        len(countries_df) + len(suppliers_df) + len(performance_df) +
        len(risk_events_df) + len(geo_events_df) + len(dependencies_df) +
        len(country_risk_history_df)
    )
    print(f"\n✅ Total rows generated: {total_rows:,}")

    dfs = {
        "countries": countries_df,
        "suppliers": suppliers_df,
        "performance": performance_df,
        "risk_events": risk_events_df,
        "geopolitical_events": geo_events_df,
        "dependencies": dependencies_df,
        "country_risk_history": country_risk_history_df,
    }

    if args.db_push:
        push_to_postgres(dfs, args)

    print("\n" + "=" * 60)
    print("  Data generation complete!")
    print("  Next step: Run the ML pipeline in Google Colab")
    print("  Upload ./output/supplier_performance.csv to Colab")
    print("=" * 60)

if __name__ == "__main__":
    main()
