-- =============================================================================
-- ProcureMind AI — Complete PostgreSQL Schema
-- Version: 1.0
-- Description: Production-grade schema for Procurement Risk Intelligence Platform
-- =============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";  -- For fuzzy text search on supplier names

-- =============================================================================
-- ENUMS
-- Centralized type definitions for categorical fields
-- =============================================================================

CREATE TYPE supplier_tier_enum AS ENUM ('Tier1', 'Tier2', 'Tier3');
-- Tier1 = Direct critical suppliers (single-source, high spend)
-- Tier2 = Important but replaceable suppliers
-- Tier3 = Commodity/spot suppliers

CREATE TYPE risk_category_enum AS ENUM ('Critical', 'High', 'Medium', 'Low');
-- Maps to numeric thresholds: Critical >0.75, High >0.50, Medium >0.25, Low <=0.25

CREATE TYPE alert_status_enum AS ENUM ('Open', 'Acknowledged', 'Resolved', 'Escalated');

CREATE TYPE simulation_type_enum AS ENUM (
    'SupplierFailure',
    'PortClosure',
    'TradeRestriction',
    'CountryRiskIncrease',
    'LeadTimeIncrease',
    'CurrencyShock',
    'NaturalDisaster'
);

CREATE TYPE geopolitical_event_type_enum AS ENUM (
    'Tariff',
    'Sanction',
    'ExportRestriction',
    'TradeDispute',
    'PoliticalInstability',
    'NaturalDisaster',
    'CurrencyCollapse',
    'PortStrike',
    'WarConflict'
);

CREATE TYPE recommendation_type_enum AS ENUM (
    'AlternativeSupplier',
    'DiversifyRegion',
    'IncreaseInventory',
    'RenegotiateContract',
    'AuditSupplier',
    'EscalateToManagement'
);

CREATE TYPE industry_enum AS ENUM (
    'Electronics',
    'Automotive',
    'Pharmaceuticals',
    'Textiles',
    'Food & Beverage',
    'Chemicals',
    'Machinery',
    'Logistics',
    'Raw Materials',
    'Software & IT'
);

-- =============================================================================
-- TABLE: countries
-- Reference table for country-level risk and metadata
-- Populated once from static data; updated quarterly
-- =============================================================================

CREATE TABLE countries (
    country_code        CHAR(2)         PRIMARY KEY,        -- ISO 3166-1 alpha-2
    country_name        VARCHAR(100)    NOT NULL,
    region              VARCHAR(60)     NOT NULL,           -- e.g. 'Southeast Asia', 'Western Europe'
    sub_region          VARCHAR(60),                        -- e.g. 'Greater Mekong'
    base_risk_score     NUMERIC(5,4)    NOT NULL            -- 0.0 to 1.0; sourced from World Bank / ICRG
                        CHECK (base_risk_score BETWEEN 0 AND 1),
    political_stability NUMERIC(5,4)   NOT NULL
                        CHECK (political_stability BETWEEN 0 AND 1),
    logistics_index     NUMERIC(5,4)   NOT NULL            -- World Bank Logistics Performance Index normalized
                        CHECK (logistics_index BETWEEN 0 AND 1),
    corruption_index    NUMERIC(5,4)   NOT NULL            -- Transparency International CPI normalized
                        CHECK (corruption_index BETWEEN 0 AND 1),
    gdp_growth_rate     NUMERIC(6,4),                       -- Annual % GDP growth
    currency_volatility NUMERIC(5,4)   NOT NULL            -- Historical FX volatility normalized
                        CHECK (currency_volatility BETWEEN 0 AND 1),
    trade_openness      NUMERIC(5,4)   NOT NULL            -- Trade/GDP ratio normalized
                        CHECK (trade_openness BETWEEN 0 AND 1),
    active_sanctions    BOOLEAN         NOT NULL DEFAULT FALSE,
    active_tariff_flag  BOOLEAN         NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- TABLE: suppliers
-- Master supplier registry. One row per unique supplier.
-- This is the central entity of the entire platform.
-- =============================================================================

CREATE TABLE suppliers (
    supplier_id             UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
    supplier_name           VARCHAR(200)    NOT NULL,
    supplier_code           VARCHAR(20)     NOT NULL UNIQUE,  -- Internal code e.g. 'SUP-00001'
    country_code            CHAR(2)         NOT NULL REFERENCES countries(country_code),
    industry                industry_enum   NOT NULL,
    tier                    supplier_tier_enum NOT NULL,

    -- Registration and lifecycle
    registration_date       DATE            NOT NULL,
    contract_start_date     DATE            NOT NULL,
    contract_expiry_date    DATE,
    is_active               BOOLEAN         NOT NULL DEFAULT TRUE,

    -- Financial profile
    annual_spend_usd        NUMERIC(15,2)   NOT NULL,       -- Total annual procurement spend
    contract_value_usd      NUMERIC(15,2),                  -- Value of current contract
    payment_terms_days      INTEGER         NOT NULL DEFAULT 30,

    -- Operational profile
    primary_category        VARCHAR(100)    NOT NULL,       -- e.g. 'Semiconductors', 'Packaging'
    sub_category            VARCHAR(100),
    certifications          TEXT[],                         -- e.g. ARRAY['ISO9001','ISO14001']
    num_employees           INTEGER,
    founded_year            INTEGER,

    -- Strategic classification
    is_single_source        BOOLEAN         NOT NULL DEFAULT FALSE,  -- TRUE = no alternative exists
    is_strategic            BOOLEAN         NOT NULL DEFAULT FALSE,  -- TRUE = board-level visibility
    dependency_score        NUMERIC(5,4)    NOT NULL DEFAULT 0.5
                            CHECK (dependency_score BETWEEN 0 AND 1),
    -- dependency_score = weighted combination of spend%, uniqueness, replaceability

    -- Operational metadata
    lead_time_days_avg      NUMERIC(6,2)    NOT NULL,
    min_order_quantity      INTEGER,
    warehouse_country_code  CHAR(2)         REFERENCES countries(country_code),

    -- Contact
    primary_contact_name    VARCHAR(100),
    primary_contact_email   VARCHAR(150),

    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- TABLE: supplier_performance
-- Monthly performance snapshots per supplier.
-- This is the largest table: 7,500 suppliers × ~48 months = ~360,000 rows.
-- Core input to all ML models.
-- =============================================================================

CREATE TABLE supplier_performance (
    performance_id          UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
    supplier_id             UUID            NOT NULL REFERENCES suppliers(supplier_id) ON DELETE CASCADE,
    period_year             SMALLINT        NOT NULL CHECK (period_year BETWEEN 2020 AND 2030),
    period_month            SMALLINT        NOT NULL CHECK (period_month BETWEEN 1 AND 12),

    -- Delivery metrics
    total_orders            INTEGER         NOT NULL CHECK (total_orders > 0),
    on_time_deliveries      INTEGER         NOT NULL CHECK (on_time_deliveries >= 0),
    late_deliveries         INTEGER         NOT NULL CHECK (late_deliveries >= 0),
    delay_rate              NUMERIC(6,5)    NOT NULL    -- late_deliveries / total_orders
                            CHECK (delay_rate BETWEEN 0 AND 1),
    avg_delay_days          NUMERIC(6,2)    NOT NULL DEFAULT 0,  -- Average days late for late orders

    -- Quality metrics
    total_units_received    INTEGER         NOT NULL,
    defective_units         INTEGER         NOT NULL DEFAULT 0,
    defect_rate             NUMERIC(6,5)    NOT NULL    -- defective_units / total_units_received
                            CHECK (defect_rate BETWEEN 0 AND 1),
    quality_score           NUMERIC(5,4)    NOT NULL    -- Composite: 1 - weighted(defect_rate, returns)
                            CHECK (quality_score BETWEEN 0 AND 1),

    -- Financial metrics
    spend_usd               NUMERIC(15,2)   NOT NULL,
    invoice_accuracy_rate   NUMERIC(6,5)    NOT NULL DEFAULT 1.0
                            CHECK (invoice_accuracy_rate BETWEEN 0 AND 1),
    price_variance_pct      NUMERIC(7,4),               -- % deviation from contracted price (can be negative)

    -- Lead time metrics
    actual_lead_time_days   NUMERIC(6,2)    NOT NULL,
    contracted_lead_time    NUMERIC(6,2)    NOT NULL,
    lead_time_variance      NUMERIC(6,2)    GENERATED ALWAYS AS (actual_lead_time_days - contracted_lead_time) STORED,

    -- Communication & compliance
    response_time_hours     NUMERIC(7,2),               -- Avg hours to respond to procurement queries
    compliance_score        NUMERIC(5,4)    NOT NULL DEFAULT 1.0
                            CHECK (compliance_score BETWEEN 0 AND 1),
    audit_passed            BOOLEAN,                    -- NULL if no audit this period

    -- Capacity utilization
    capacity_utilization    NUMERIC(5,4)                -- 0-1; high utilization = delivery risk
                            CHECK (capacity_utilization BETWEEN 0 AND 1),

    -- Composite computed score (pre-computed for query performance)
    -- Formula applied in data generation: weighted average of all metrics
    composite_performance_score NUMERIC(5,4) NOT NULL
                            CHECK (composite_performance_score BETWEEN 0 AND 1),

    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    -- Prevent duplicate monthly records
    CONSTRAINT uq_supplier_period UNIQUE (supplier_id, period_year, period_month),

    -- Business logic constraint
    CONSTRAINT chk_delivery_counts CHECK (on_time_deliveries + late_deliveries <= total_orders)
);

-- =============================================================================
-- TABLE: supplier_risk_scores
-- Output of the ML Risk Prediction model.
-- One row per supplier per scoring run (monthly cadence in production).
-- Stores both the score AND the SHAP explanation vector.
-- =============================================================================

CREATE TABLE supplier_risk_scores (
    score_id                UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
    supplier_id             UUID            NOT NULL REFERENCES suppliers(supplier_id) ON DELETE CASCADE,
    scoring_date            DATE            NOT NULL,
    model_version           VARCHAR(20)     NOT NULL DEFAULT 'v1.0',

    -- Core outputs
    risk_score              NUMERIC(5,4)    NOT NULL
                            CHECK (risk_score BETWEEN 0 AND 1),
    risk_category           risk_category_enum NOT NULL,
    failure_probability_30d NUMERIC(5,4)    NOT NULL    -- P(significant deterioration in 30 days)
                            CHECK (failure_probability_30d BETWEEN 0 AND 1),
    failure_probability_90d NUMERIC(5,4)    NOT NULL    -- P(significant deterioration in 90 days)
                            CHECK (failure_probability_90d BETWEEN 0 AND 1),

    -- SHAP explanation values (stored as JSONB for flexibility)
    -- Structure: {"delay_rate": 0.23, "defect_rate": 0.15, "country_risk": 0.18, ...}
    shap_values             JSONB           NOT NULL DEFAULT '{}',

    -- Human-readable explanation generated from SHAP
    -- e.g. "Primary risk driver: delay_rate (23% contribution). Country risk elevated due to..."
    explanation_text        TEXT,

    -- Trend vs previous scoring
    previous_risk_score     NUMERIC(5,4),
    score_delta             NUMERIC(5,4),               -- Positive = worsening
    trend_direction         VARCHAR(10)                 -- 'Improving', 'Stable', 'Worsening'
                            CHECK (trend_direction IN ('Improving', 'Stable', 'Worsening')),

    -- Confidence of the model prediction (from XGBoost probability calibration)
    model_confidence        NUMERIC(5,4)    NOT NULL DEFAULT 0.85
                            CHECK (model_confidence BETWEEN 0 AND 1),

    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    -- Latest score per supplier is the one with MAX(scoring_date)
    CONSTRAINT uq_supplier_scoring_date UNIQUE (supplier_id, scoring_date)
);

-- =============================================================================
-- TABLE: risk_events
-- Discrete risk events linked to suppliers.
-- Distinct from continuous risk scores — these are point-in-time incidents.
-- Examples: late shipment crisis, quality recall, natural disaster affecting supplier
-- =============================================================================

CREATE TABLE risk_events (
    event_id                UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
    supplier_id             UUID            NOT NULL REFERENCES suppliers(supplier_id) ON DELETE CASCADE,
    event_date              DATE            NOT NULL,
    event_type              VARCHAR(80)     NOT NULL,
    -- e.g. 'DeliveryFailure', 'QualityRecall', 'FinancialDistress', 'NaturalDisaster',
    --      'ComplianceViolation', 'KeyPersonnelLoss', 'CyberIncident', 'PortDisruption'

    severity                risk_category_enum NOT NULL,
    impact_score            NUMERIC(5,4)    NOT NULL    -- Estimated business impact 0-1
                            CHECK (impact_score BETWEEN 0 AND 1),
    description             TEXT            NOT NULL,
    financial_impact_usd    NUMERIC(15,2),             -- Estimated $ impact if known
    resolution_date         DATE,
    is_resolved             BOOLEAN         NOT NULL DEFAULT FALSE,
    linked_geopolitical_event_id UUID,                 -- FK set after geopolitical_events table created

    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- TABLE: geopolitical_events
-- Tracks macro-level events that affect country risk scores.
-- These propagate to all suppliers in affected countries.
-- =============================================================================

CREATE TABLE geopolitical_events (
    geo_event_id            UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_name              VARCHAR(200)    NOT NULL,
    event_type              geopolitical_event_type_enum NOT NULL,
    affected_countries      CHAR(2)[]       NOT NULL,   -- Array of ISO country codes
    start_date              DATE            NOT NULL,
    end_date                DATE,                       -- NULL = ongoing
    is_active               BOOLEAN         NOT NULL DEFAULT TRUE,

    -- Risk impact quantification
    risk_score_delta        NUMERIC(5,4)    NOT NULL    -- How much to add to base_risk_score
                            CHECK (risk_score_delta BETWEEN -1 AND 1),
    affected_industries     industry_enum[],            -- NULL = all industries affected
    tariff_rate_pct         NUMERIC(6,3),               -- If event_type = 'Tariff'
    description             TEXT            NOT NULL,
    source_url              TEXT,

    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- Add FK from risk_events to geopolitical_events now that both tables exist
ALTER TABLE risk_events
    ADD CONSTRAINT fk_risk_event_geo
    FOREIGN KEY (linked_geopolitical_event_id)
    REFERENCES geopolitical_events(geo_event_id);

-- =============================================================================
-- TABLE: early_warning_signals
-- Output of the Early Warning ML model.
-- Flags suppliers showing early deterioration signals BEFORE risk score spikes.
-- This is the "predict deterioration before it happens" feature.
-- =============================================================================

CREATE TABLE early_warning_signals (
    warning_id              UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
    supplier_id             UUID            NOT NULL REFERENCES suppliers(supplier_id) ON DELETE CASCADE,
    detected_date           DATE            NOT NULL,
    signal_type             VARCHAR(80)     NOT NULL,
    -- e.g. 'TrendDegradation', 'AnomalyDetected', 'CountryRiskEscalation',
    --      'CapacityStress', 'FinancialStress', 'QualitySlip'

    -- Model outputs
    deterioration_probability NUMERIC(5,4)  NOT NULL
                            CHECK (deterioration_probability BETWEEN 0 AND 1),
    predicted_risk_category risk_category_enum NOT NULL,
    predicted_timeframe_days INTEGER        NOT NULL,   -- "Expected to worsen within N days"

    -- Contributing signals (top 3 from Isolation Forest + trend model)
    primary_signal          VARCHAR(100),
    secondary_signal        VARCHAR(100),
    tertiary_signal         VARCHAR(100),

    -- Alert lifecycle
    alert_status            alert_status_enum NOT NULL DEFAULT 'Open',
    acknowledged_by         UUID,                       -- FK to users table (added later)
    acknowledged_at         TIMESTAMPTZ,
    resolved_at             TIMESTAMPTZ,
    notes                   TEXT,

    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- TABLE: supplier_clusters
-- Output of the Supplier Segmentation model (K-Means).
-- Stores cluster assignment and business interpretation per supplier.
-- =============================================================================

CREATE TABLE supplier_clusters (
    cluster_record_id       UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
    supplier_id             UUID            NOT NULL REFERENCES suppliers(supplier_id) ON DELETE CASCADE,
    clustering_run_date     DATE            NOT NULL,
    model_version           VARCHAR(20)     NOT NULL DEFAULT 'v1.0',

    -- K-Means outputs (6 clusters recommended)
    cluster_id              SMALLINT        NOT NULL CHECK (cluster_id BETWEEN 0 AND 9),
    cluster_label           VARCHAR(80)     NOT NULL,
    -- Labels assigned post-clustering based on centroid analysis:
    -- 'Strategic Reliable', 'High Spend Risky', 'Emerging Stable',
    -- 'Low Spend Stable', 'Critical Single Source', 'Deteriorating Watch'

    cluster_description     TEXT,
    distance_to_centroid    NUMERIC(10,6),              -- Mahalanobis distance; lower = more typical member

    -- Cluster-level statistics (denormalized for dashboard performance)
    cluster_avg_risk        NUMERIC(5,4),
    cluster_size            INTEGER,

    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_supplier_cluster_run UNIQUE (supplier_id, clustering_run_date)
);

-- =============================================================================
-- TABLE: alternative_supplier_recommendations
-- Output of the Recommendation Engine.
-- For each high-risk supplier, pre-computed alternatives ranked by similarity.
-- =============================================================================

CREATE TABLE alternative_supplier_recommendations (
    recommendation_id       UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
    source_supplier_id      UUID            NOT NULL REFERENCES suppliers(supplier_id) ON DELETE CASCADE,
    alternative_supplier_id UUID            NOT NULL REFERENCES suppliers(supplier_id) ON DELETE CASCADE,
    generated_date          DATE            NOT NULL,

    -- Scoring
    similarity_score        NUMERIC(5,4)    NOT NULL    -- Cosine similarity 0-1
                            CHECK (similarity_score BETWEEN 0 AND 1),
    overall_recommendation_score NUMERIC(5,4) NOT NULL  -- Weighted: similarity + risk + capacity
                            CHECK (overall_recommendation_score BETWEEN 0 AND 1),
    rank                    SMALLINT        NOT NULL,   -- 1 = best alternative

    -- Matching dimensions (how well does the alternative match on each axis)
    industry_match          BOOLEAN         NOT NULL,
    region_match            BOOLEAN         NOT NULL,
    capacity_adequate       BOOLEAN,
    risk_score_better       BOOLEAN         NOT NULL,
    lead_time_comparable    BOOLEAN,

    -- Transition effort estimate
    estimated_onboarding_weeks INTEGER,
    estimated_transition_cost_usd NUMERIC(12,2),
    transition_risk         risk_category_enum,

    -- Reasoning text for display
    recommendation_reason   TEXT,

    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_source_alt_date UNIQUE (source_supplier_id, alternative_supplier_id, generated_date),
    CONSTRAINT chk_no_self_recommendation CHECK (source_supplier_id != alternative_supplier_id)
);

-- =============================================================================
-- TABLE: simulations
-- What-If scenario simulation records.
-- Each simulation run is persisted for replay and audit.
-- =============================================================================

CREATE TABLE simulations (
    simulation_id           UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
    simulation_name         VARCHAR(200)    NOT NULL,
    simulation_type         simulation_type_enum NOT NULL,
    created_by              UUID,                       -- FK to users (added later)
    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    -- Input parameters (JSONB allows any scenario type to store relevant params)
    -- SupplierFailure: {"supplier_id": "...", "failure_duration_days": 90}
    -- PortClosure:     {"port_name": "Shanghai", "closure_days": 30, "affected_countries": ["CN"]}
    -- TradeRestriction:{"source_country": "CN", "tariff_increase_pct": 25}
    scenario_parameters     JSONB           NOT NULL,

    -- Affected entity scope
    affected_supplier_ids   UUID[],                     -- Which suppliers are in the blast radius
    affected_country_codes  CHAR(2)[],

    -- Simulation outputs (JSONB for flexibility across scenario types)
    -- Structure: {"risk_delta_by_supplier": {...}, "total_spend_at_risk": 12000000,
    --             "cascading_failures": [...], "recommended_actions": [...]}
    simulation_results      JSONB,

    -- Aggregate metrics (denormalized for quick dashboard display)
    total_spend_at_risk_usd NUMERIC(15,2),
    num_suppliers_affected  INTEGER,
    avg_risk_score_delta    NUMERIC(5,4),
    execution_time_ms       INTEGER,

    is_complete             BOOLEAN         NOT NULL DEFAULT FALSE,
    error_message           TEXT
);

-- =============================================================================
-- TABLE: supplier_dependencies
-- Explicit dependency graph edges.
-- Models: which supplier depends on which other supplier (sub-supplier network)
-- AND which internal business unit depends on which supplier.
-- Used by React Flow dependency graph visualization.
-- =============================================================================

CREATE TABLE supplier_dependencies (
    dependency_id           UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
    parent_supplier_id      UUID            NOT NULL REFERENCES suppliers(supplier_id) ON DELETE CASCADE,
    child_supplier_id       UUID            NOT NULL REFERENCES suppliers(supplier_id) ON DELETE CASCADE,
    dependency_type         VARCHAR(50)     NOT NULL DEFAULT 'SubSupplier',
    -- 'SubSupplier' = child supplies components to parent
    -- 'SharedLogistics' = both use same logistics provider
    -- 'SharedRawMaterial' = both source the same critical raw material

    dependency_strength     NUMERIC(5,4)    NOT NULL DEFAULT 0.5
                            CHECK (dependency_strength BETWEEN 0 AND 1),
    -- 1.0 = parent completely depends on child; 0.1 = minor dependency

    material_category       VARCHAR(100),               -- What is being supplied
    annual_value_usd        NUMERIC(15,2),
    is_critical_path        BOOLEAN         NOT NULL DEFAULT FALSE,

    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_no_self_dependency CHECK (parent_supplier_id != child_supplier_id),
    CONSTRAINT uq_dependency_pair UNIQUE (parent_supplier_id, child_supplier_id, dependency_type)
);

-- =============================================================================
-- TABLE: users
-- Platform user accounts with role-based access
-- =============================================================================

CREATE TABLE users (
    user_id                 UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
    email                   VARCHAR(200)    NOT NULL UNIQUE,
    password_hash           VARCHAR(255)    NOT NULL,
    full_name               VARCHAR(150)    NOT NULL,
    role                    VARCHAR(30)     NOT NULL DEFAULT 'Analyst'
                            CHECK (role IN ('Admin', 'Executive', 'Analyst', 'Viewer')),
    department              VARCHAR(100),
    is_active               BOOLEAN         NOT NULL DEFAULT TRUE,
    last_login              TIMESTAMPTZ,
    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- Add FK from early_warning_signals to users now that users table exists
ALTER TABLE early_warning_signals
    ADD CONSTRAINT fk_warning_acknowledged_by
    FOREIGN KEY (acknowledged_by)
    REFERENCES users(user_id);

-- Add FK from simulations to users
ALTER TABLE simulations
    ADD CONSTRAINT fk_simulation_created_by
    FOREIGN KEY (created_by)
    REFERENCES users(user_id);

-- =============================================================================
-- TABLE: ai_conversations
-- Stores all Procurement Copilot conversation history.
-- Full context is stored so conversations can be resumed and audited.
-- =============================================================================

CREATE TABLE ai_conversations (
    conversation_id         UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id                 UUID            NOT NULL REFERENCES users(user_id),
    session_title           VARCHAR(200),               -- Auto-generated from first message
    started_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    last_message_at         TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    is_archived             BOOLEAN         NOT NULL DEFAULT FALSE,

    -- Context snapshot at conversation start (what the AI was given as context)
    -- Includes: supplier context, risk scores, active alerts, simulation results
    initial_context_snapshot JSONB
);

CREATE TABLE ai_messages (
    message_id              UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id         UUID            NOT NULL REFERENCES ai_conversations(conversation_id) ON DELETE CASCADE,
    role                    VARCHAR(10)     NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content                 TEXT            NOT NULL,
    -- Metadata about what data was injected into this message's context
    context_supplier_ids    UUID[],         -- Which suppliers were part of context
    tokens_used             INTEGER,
    model_used              VARCHAR(50),
    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- TABLE: executive_reports
-- Generated executive intelligence reports (weekly summaries, risk briefs)
-- =============================================================================

CREATE TABLE executive_reports (
    report_id               UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
    report_type             VARCHAR(50)     NOT NULL
                            CHECK (report_type IN ('WeeklySummary', 'RiskBrief', 'SupplierAudit', 'SimulationReport')),
    report_title            VARCHAR(300)    NOT NULL,
    generated_by            UUID            REFERENCES users(user_id),
    generated_at            TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    -- Report content
    report_content          TEXT            NOT NULL,   -- Full markdown/HTML report body
    key_metrics_snapshot    JSONB,                      -- {"total_critical_suppliers": 23, ...}
    supplier_ids_referenced UUID[],

    -- For simulation reports
    linked_simulation_id    UUID            REFERENCES simulations(simulation_id),

    tokens_used             INTEGER,
    is_published            BOOLEAN         NOT NULL DEFAULT FALSE
);

-- =============================================================================
-- TABLE: country_risk_history
-- Time-series of country risk scores.
-- Enables trend analysis and geopolitical risk charts.
-- =============================================================================

CREATE TABLE country_risk_history (
    history_id              UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
    country_code            CHAR(2)         NOT NULL REFERENCES countries(country_code),
    record_date             DATE            NOT NULL,
    risk_score              NUMERIC(5,4)    NOT NULL CHECK (risk_score BETWEEN 0 AND 1),
    political_stability     NUMERIC(5,4)    CHECK (political_stability BETWEEN 0 AND 1),
    logistics_index         NUMERIC(5,4)    CHECK (logistics_index BETWEEN 0 AND 1),
    notes                   TEXT,           -- e.g. 'US-China tariff escalation'

    CONSTRAINT uq_country_date UNIQUE (country_code, record_date)
);

-- =============================================================================
-- INDEXES
-- Performance-critical indexes designed for the app's query patterns
-- =============================================================================

-- suppliers: frequent filters on country, industry, tier, risk
CREATE INDEX idx_suppliers_country ON suppliers(country_code);
CREATE INDEX idx_suppliers_industry ON suppliers(industry);
CREATE INDEX idx_suppliers_tier ON suppliers(tier);
CREATE INDEX idx_suppliers_is_active ON suppliers(is_active);
CREATE INDEX idx_suppliers_is_strategic ON suppliers(is_strategic);
CREATE INDEX idx_suppliers_dependency_score ON suppliers(dependency_score DESC);
CREATE INDEX idx_suppliers_name_trgm ON suppliers USING gin(supplier_name gin_trgm_ops);

-- supplier_performance: almost all queries filter on supplier + date range
CREATE INDEX idx_perf_supplier_period ON supplier_performance(supplier_id, period_year, period_month);
CREATE INDEX idx_perf_delay_rate ON supplier_performance(delay_rate DESC);
CREATE INDEX idx_perf_defect_rate ON supplier_performance(defect_rate DESC);
CREATE INDEX idx_perf_period ON supplier_performance(period_year, period_month);

-- supplier_risk_scores: always want latest score per supplier
CREATE INDEX idx_risk_supplier_date ON supplier_risk_scores(supplier_id, scoring_date DESC);
CREATE INDEX idx_risk_score ON supplier_risk_scores(risk_score DESC);
CREATE INDEX idx_risk_category ON supplier_risk_scores(risk_category);
CREATE INDEX idx_risk_scoring_date ON supplier_risk_scores(scoring_date DESC);
-- GIN index on SHAP values for querying by specific feature contribution
CREATE INDEX idx_risk_shap ON supplier_risk_scores USING gin(shap_values);

-- risk_events: filter by supplier, date, severity
CREATE INDEX idx_events_supplier ON risk_events(supplier_id);
CREATE INDEX idx_events_date ON risk_events(event_date DESC);
CREATE INDEX idx_events_severity ON risk_events(severity);
CREATE INDEX idx_events_unresolved ON risk_events(supplier_id) WHERE is_resolved = FALSE;

-- early_warning_signals: always query open alerts first
CREATE INDEX idx_ews_supplier ON early_warning_signals(supplier_id);
CREATE INDEX idx_ews_status ON early_warning_signals(alert_status);
CREATE INDEX idx_ews_open ON early_warning_signals(detected_date DESC) WHERE alert_status = 'Open';
CREATE INDEX idx_ews_probability ON early_warning_signals(deterioration_probability DESC);

-- simulations
CREATE INDEX idx_sim_type ON simulations(simulation_type);
CREATE INDEX idx_sim_created ON simulations(created_at DESC);

-- ai_conversations and messages
CREATE INDEX idx_ai_conv_user ON ai_conversations(user_id);
CREATE INDEX idx_ai_msg_conv ON ai_messages(conversation_id, created_at);

-- dependencies
CREATE INDEX idx_dep_parent ON supplier_dependencies(parent_supplier_id);
CREATE INDEX idx_dep_child ON supplier_dependencies(child_supplier_id);
CREATE INDEX idx_dep_critical ON supplier_dependencies(parent_supplier_id) WHERE is_critical_path = TRUE;

-- geopolitical events: filter by active, country, type
CREATE INDEX idx_geo_active ON geopolitical_events(is_active) WHERE is_active = TRUE;
CREATE INDEX idx_geo_countries ON geopolitical_events USING gin(affected_countries);

-- country risk history
CREATE INDEX idx_crh_country_date ON country_risk_history(country_code, record_date DESC);

-- =============================================================================
-- VIEWS
-- Pre-built query logic for common dashboard needs
-- =============================================================================

-- Latest risk score per supplier (most frequently needed query in the app)
CREATE VIEW v_supplier_current_risk AS
SELECT DISTINCT ON (srs.supplier_id)
    s.supplier_id,
    s.supplier_name,
    s.supplier_code,
    s.country_code,
    s.industry,
    s.tier,
    s.is_single_source,
    s.is_strategic,
    s.dependency_score,
    s.annual_spend_usd,
    srs.risk_score,
    srs.risk_category,
    srs.failure_probability_30d,
    srs.failure_probability_90d,
    srs.shap_values,
    srs.explanation_text,
    srs.trend_direction,
    srs.score_delta,
    srs.scoring_date,
    c.country_name,
    c.base_risk_score AS country_risk_score
FROM suppliers s
JOIN supplier_risk_scores srs ON srs.supplier_id = s.supplier_id
JOIN countries c ON c.country_code = s.country_code
WHERE s.is_active = TRUE
ORDER BY srs.supplier_id, srs.scoring_date DESC;

-- Executive summary metrics (used by dashboard KPI cards)
CREATE VIEW v_executive_summary AS
SELECT
    COUNT(*)                                                    AS total_active_suppliers,
    COUNT(*) FILTER (WHERE risk_category = 'Critical')          AS critical_suppliers,
    COUNT(*) FILTER (WHERE risk_category = 'High')              AS high_risk_suppliers,
    COUNT(*) FILTER (WHERE risk_category = 'Medium')            AS medium_risk_suppliers,
    COUNT(*) FILTER (WHERE risk_category = 'Low')               AS low_risk_suppliers,
    COUNT(*) FILTER (WHERE is_single_source = TRUE
                      AND risk_category IN ('Critical','High')) AS single_source_at_risk,
    ROUND(AVG(risk_score)::NUMERIC, 4)                          AS avg_portfolio_risk,
    SUM(annual_spend_usd) FILTER (
        WHERE risk_category IN ('Critical','High'))             AS spend_at_risk_usd,
    COUNT(*) FILTER (WHERE trend_direction = 'Worsening')       AS suppliers_worsening
FROM v_supplier_current_risk;

-- =============================================================================
-- UPDATED_AT trigger function (auto-maintain updated_at on all relevant tables)
-- =============================================================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_suppliers_updated_at
    BEFORE UPDATE ON suppliers
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_countries_updated_at
    BEFORE UPDATE ON countries
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_geo_events_updated_at
    BEFORE UPDATE ON geopolitical_events
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_ews_updated_at
    BEFORE UPDATE ON early_warning_signals
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- =============================================================================
-- END OF SCHEMA
-- =============================================================================
