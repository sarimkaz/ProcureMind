-- =============================================================================
-- ProcureMind AI — Data Import Script
-- Run AFTER: 001_create_schema.sql
-- Run AFTER: python generate_data.py (CSVs must be in ./output/)
--
-- Usage in psql:
--   \i 002_import_data.sql
--
-- OR run via pgAdmin 4:
--   Open Query Tool → paste this file → Execute
--
-- IMPORTANT: Update the file paths below to match your system.
-- On Windows: use forward slashes: C:/Users/YourName/procuremind/ml/data_generation/output/
-- On Mac/Linux: /home/yourname/procuremind/ml/data_generation/output/
-- =============================================================================

-- Set this variable to your output directory path
-- MODIFY THIS LINE before running:
\set output_dir '/absolute/path/to/procuremind/ml/data_generation/output'

-- =============================================================================
-- Disable triggers and constraints during bulk load for performance
-- (Re-enabled at end of script)
-- =============================================================================

SET session_replication_role = 'replica';

-- =============================================================================
-- IMPORT ORDER MATTERS (foreign key dependencies)
-- 1. countries (no dependencies)
-- 2. suppliers (depends on countries)
-- 3. supplier_performance (depends on suppliers)
-- 4. geopolitical_events (no dependencies)
-- 5. risk_events (depends on suppliers, geopolitical_events)
-- 6. supplier_dependencies (depends on suppliers)
-- 7. country_risk_history (depends on countries)
-- =============================================================================

-- 1. Countries
\echo 'Importing countries...'
\copy countries(country_code, country_name, region, sub_region, base_risk_score, political_stability, logistics_index, corruption_index, gdp_growth_rate, currency_volatility, trade_openness, active_sanctions, active_tariff_flag, created_at, updated_at)
FROM PROGRAM 'cat /absolute/path/to/procuremind/ml/data_generation/output/countries.csv'
WITH (FORMAT CSV, HEADER TRUE, NULL '');

-- 2. Suppliers
\echo 'Importing suppliers... (this may take 30-60 seconds)'
\copy suppliers(supplier_id, supplier_name, supplier_code, country_code, industry, tier, registration_date, contract_start_date, contract_expiry_date, is_active, annual_spend_usd, contract_value_usd, payment_terms_days, primary_category, sub_category, certifications, num_employees, founded_year, is_single_source, is_strategic, dependency_score, lead_time_days_avg, min_order_quantity, warehouse_country_code, primary_contact_name, primary_contact_email, created_at, updated_at)
FROM PROGRAM 'cat /absolute/path/to/procuremind/ml/data_generation/output/suppliers.csv'
WITH (FORMAT CSV, HEADER TRUE, NULL '');

-- 3. Supplier Performance (largest table — may take 2-5 minutes)
\echo 'Importing supplier_performance... (~360K rows, please wait)'
\copy supplier_performance(performance_id, supplier_id, period_year, period_month, total_orders, on_time_deliveries, late_deliveries, delay_rate, avg_delay_days, total_units_received, defective_units, defect_rate, quality_score, spend_usd, invoice_accuracy_rate, price_variance_pct, actual_lead_time_days, contracted_lead_time, response_time_hours, compliance_score, audit_passed, capacity_utilization, composite_performance_score, created_at)
FROM PROGRAM 'cat /absolute/path/to/procuremind/ml/data_generation/output/supplier_performance.csv'
WITH (FORMAT CSV, HEADER TRUE, NULL '');

-- 4. Geopolitical Events
\echo 'Importing geopolitical_events...'
\copy geopolitical_events(geo_event_id, event_name, event_type, affected_countries, start_date, end_date, is_active, risk_score_delta, affected_industries, tariff_rate_pct, description, source_url, created_at, updated_at)
FROM PROGRAM 'cat /absolute/path/to/procuremind/ml/data_generation/output/geopolitical_events.csv'
WITH (FORMAT CSV, HEADER TRUE, NULL '');

-- 5. Risk Events
\echo 'Importing risk_events...'
\copy risk_events(event_id, supplier_id, event_date, event_type, severity, impact_score, description, financial_impact_usd, resolution_date, is_resolved, linked_geopolitical_event_id, created_at)
FROM PROGRAM 'cat /absolute/path/to/procuremind/ml/data_generation/output/risk_events.csv'
WITH (FORMAT CSV, HEADER TRUE, NULL '');

-- 6. Supplier Dependencies
\echo 'Importing supplier_dependencies...'
\copy supplier_dependencies(dependency_id, parent_supplier_id, child_supplier_id, dependency_type, dependency_strength, material_category, annual_value_usd, is_critical_path, created_at)
FROM PROGRAM 'cat /absolute/path/to/procuremind/ml/data_generation/output/supplier_dependencies.csv'
WITH (FORMAT CSV, HEADER TRUE, NULL '');

-- 7. Country Risk History
\echo 'Importing country_risk_history...'
\copy country_risk_history(history_id, country_code, record_date, risk_score, political_stability, logistics_index, notes)
FROM PROGRAM 'cat /absolute/path/to/procuremind/ml/data_generation/output/country_risk_history.csv'
WITH (FORMAT CSV, HEADER TRUE, NULL '');

-- =============================================================================
-- Re-enable triggers and constraints
-- =============================================================================

SET session_replication_role = 'DEFAULT';

-- =============================================================================
-- SEED: Demo user accounts
-- =============================================================================

INSERT INTO users (user_id, email, password_hash, full_name, role, department, is_active, created_at)
VALUES
    (uuid_generate_v4(), 'admin@procuremind.ai',    '$2b$12$PLACEHOLDER_HASH_ADMIN',    'Alex Chen',       'Admin',     'IT',               TRUE, NOW()),
    (uuid_generate_v4(), 'executive@procuremind.ai', '$2b$12$PLACEHOLDER_HASH_EXEC',    'Sarah Mitchell',  'Executive', 'C-Suite',          TRUE, NOW()),
    (uuid_generate_v4(), 'analyst@procuremind.ai',   '$2b$12$PLACEHOLDER_HASH_ANALYST', 'David Kumar',     'Analyst',   'Procurement',      TRUE, NOW()),
    (uuid_generate_v4(), 'viewer@procuremind.ai',    '$2b$12$PLACEHOLDER_HASH_VIEWER',  'Maria Rodriguez', 'Viewer',    'Supply Chain',     TRUE, NOW());

-- NOTE: Replace PLACEHOLDER_HASH_* with bcrypt hashes of your demo passwords
-- Default demo password for all: "ProcureMind2024!"
-- Generate hashes with: node -e "const bcrypt = require('bcrypt'); bcrypt.hash('ProcureMind2024!', 12).then(console.log)"

-- =============================================================================
-- VERIFY IMPORT
-- =============================================================================

\echo ''
\echo '======================================================'
\echo 'Import verification — row counts per table:'
\echo '======================================================'

SELECT 'countries'             AS table_name, COUNT(*) AS row_count FROM countries
UNION ALL
SELECT 'suppliers',             COUNT(*) FROM suppliers
UNION ALL
SELECT 'supplier_performance',  COUNT(*) FROM supplier_performance
UNION ALL
SELECT 'risk_events',           COUNT(*) FROM risk_events
UNION ALL
SELECT 'geopolitical_events',   COUNT(*) FROM geopolitical_events
UNION ALL
SELECT 'supplier_dependencies', COUNT(*) FROM supplier_dependencies
UNION ALL
SELECT 'country_risk_history',  COUNT(*) FROM country_risk_history
UNION ALL
SELECT 'users',                 COUNT(*) FROM users
ORDER BY table_name;

\echo ''
\echo 'Quick sanity checks:'

-- Check: total spend at risk
SELECT
    risk_category,
    COUNT(*) AS supplier_count,
    ROUND(AVG(risk_score)::NUMERIC, 3) AS avg_risk,
    ROUND(SUM(annual_spend_usd)/1e6, 1) AS total_spend_millions
FROM v_supplier_current_risk
GROUP BY risk_category
ORDER BY avg_risk DESC;

\echo 'Import complete. ProcureMind AI database is ready.'
