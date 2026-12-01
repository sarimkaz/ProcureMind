// =============================================================================
// services/supplier.service.js — All Supplier-Related DB Queries
// Controllers call these functions — no raw SQL in routes or controllers.
// =============================================================================

const { query } = require('../../config/db');
const NodeCache = require('node-cache');
const { createError } = require('../middleware/errorHandler');

// LRU cache — supplier list pages are queried repeatedly during demos
const cache = new NodeCache({
  stdTTL: parseInt(process.env.CACHE_TTL_SECONDS || '300'),
  checkperiod: 60,
  useClones: false,
});

// =============================================================================
// LIST SUPPLIERS (paginated, filterable, sortable)
// =============================================================================

/**
 * Get paginated supplier list with latest risk scores.
 * Supports filters: risk_category, industry, country_code, tier, search (name)
 */
const getSuppliers = async ({
  page = 1,
  limit = 50,
  sortBy = 'risk_score',
  sortOrder = 'desc',
  riskCategory,
  industry,
  countryCode,
  tier,
  search,
  isStrategic,
  isSingleSource,
}) => {
  const offset = (page - 1) * limit;
  const params = [];
  const conditions = ['s.is_active = TRUE'];

  // Dynamic WHERE conditions
  if (riskCategory) {
    params.push(riskCategory);
    conditions.push(`srs.risk_category = $${params.length}`);
  }
  if (industry) {
    params.push(industry);
    conditions.push(`s.industry = $${params.length}`);
  }
  if (countryCode) {
    params.push(countryCode);
    conditions.push(`s.country_code = $${params.length}`);
  }
  if (tier) {
    params.push(tier);
    conditions.push(`s.tier = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(s.supplier_name ILIKE $${params.length} OR s.supplier_code ILIKE $${params.length})`);
  }
  if (isStrategic === 'true') conditions.push('s.is_strategic = TRUE');
  if (isSingleSource === 'true') conditions.push('s.is_single_source = TRUE');

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // Validate sort column (prevent SQL injection via sort param)
  const allowedSortCols = {
    risk_score: 'srs.risk_score',
    supplier_name: 's.supplier_name',
    annual_spend_usd: 's.annual_spend_usd',
    failure_probability_30d: 'srs.failure_probability_30d',
    dependency_score: 's.dependency_score',
    country_code: 's.country_code',
    industry: 's.industry',
  };
  const sortCol = allowedSortCols[sortBy] || 'srs.risk_score';
  const sortDir = sortOrder.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

  // Paginated query with latest risk score JOIN
  const dataQuery = `
    SELECT
      s.supplier_id,
      s.supplier_name,
      s.supplier_code,
      s.country_code,
      c.country_name,
      s.industry,
      s.tier,
      s.is_single_source,
      s.is_strategic,
      s.dependency_score,
      s.annual_spend_usd,
      s.lead_time_days_avg,
      srs.risk_score,
      srs.risk_category,
      srs.failure_probability_30d,
      srs.failure_probability_90d,
      srs.trend_direction,
      srs.score_delta,
      srs.scoring_date,
      srs.explanation_text,
      COALESCE(ews.open_alerts, 0) AS open_alert_count
    FROM suppliers s
    LEFT JOIN LATERAL (
      SELECT risk_score, risk_category, failure_probability_30d,
             failure_probability_90d, trend_direction, score_delta,
             scoring_date, explanation_text
      FROM supplier_risk_scores
      WHERE supplier_id = s.supplier_id
      ORDER BY scoring_date DESC
      LIMIT 1
    ) srs ON TRUE
    LEFT JOIN countries c ON c.country_code = s.country_code
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS open_alerts
      FROM early_warning_signals
      WHERE supplier_id = s.supplier_id AND alert_status = 'Open'
    ) ews ON TRUE
    ${whereClause}
    ORDER BY ${sortCol} ${sortDir} NULLS LAST
    LIMIT $${params.length + 1} OFFSET $${params.length + 2}
  `;

  // Count query (same filters, no pagination)
  const countQuery = `
    SELECT COUNT(*) AS total
    FROM suppliers s
    LEFT JOIN LATERAL (
      SELECT risk_score, risk_category
      FROM supplier_risk_scores
      WHERE supplier_id = s.supplier_id
      ORDER BY scoring_date DESC LIMIT 1
    ) srs ON TRUE
    ${whereClause}
  `;

  params.push(limit, offset);

  const [dataResult, countResult] = await Promise.all([
    query(dataQuery, params),
    query(countQuery, params.slice(0, -2)), // count query doesn't use limit/offset
  ]);

  const total = parseInt(countResult.rows[0].total);
  return {
    suppliers: dataResult.rows,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      hasNext: page * limit < total,
      hasPrev: page > 1,
    },
  };
};

// =============================================================================
// GET SINGLE SUPPLIER (full detail)
// =============================================================================

const getSupplierById = async (supplierId) => {
  const result = await query(
    `SELECT
      s.*,
      c.country_name,
      c.base_risk_score        AS country_risk_score,
      c.political_stability,
      c.logistics_index,
      c.currency_volatility,
      c.active_sanctions,
      srs.risk_score,
      srs.risk_category,
      srs.failure_probability_30d,
      srs.failure_probability_90d,
      srs.shap_values,
      srs.explanation_text,
      srs.trend_direction,
      srs.score_delta,
      srs.scoring_date,
      srs.model_confidence,
      sc.cluster_label,
      sc.cluster_id,
      COALESCE(ews_count.open_alerts, 0) AS open_alert_count,
      COALESCE(evt_count.total_events, 0) AS total_risk_events
    FROM suppliers s
    LEFT JOIN countries c ON c.country_code = s.country_code
    LEFT JOIN LATERAL (
      SELECT risk_score, risk_category, failure_probability_30d,
             failure_probability_90d, shap_values, explanation_text,
             trend_direction, score_delta, scoring_date, model_confidence
      FROM supplier_risk_scores
      WHERE supplier_id = s.supplier_id
      ORDER BY scoring_date DESC LIMIT 1
    ) srs ON TRUE
    LEFT JOIN LATERAL (
      SELECT cluster_label, cluster_id
      FROM supplier_clusters
      WHERE supplier_id = s.supplier_id
      ORDER BY clustering_run_date DESC LIMIT 1
    ) sc ON TRUE
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS open_alerts
      FROM early_warning_signals
      WHERE supplier_id = s.supplier_id AND alert_status = 'Open'
    ) ews_count ON TRUE
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS total_events
      FROM risk_events
      WHERE supplier_id = s.supplier_id
    ) evt_count ON TRUE
    WHERE s.supplier_id = $1`,
    [supplierId]
  );

  if (result.rows.length === 0) throw createError(404, `Supplier ${supplierId} not found`);
  return result.rows[0];
};

// =============================================================================
// GET SUPPLIER PERFORMANCE HISTORY (48-month time series)
// =============================================================================

const getSupplierHistory = async (supplierId, months = 48) => {
  const result = await query(
    `SELECT
      period_year,
      period_month,
      delay_rate,
      defect_rate,
      quality_score,
      composite_performance_score,
      capacity_utilization,
      compliance_score,
      spend_usd,
      total_orders,
      late_deliveries,
      actual_lead_time_days,
      contracted_lead_time,
      TO_DATE(period_year::TEXT || '-' || LPAD(period_month::TEXT, 2, '0') || '-01', 'YYYY-MM-DD') AS period_date
    FROM supplier_performance
    WHERE supplier_id = $1
    ORDER BY period_year ASC, period_month ASC
    LIMIT $2`,
    [supplierId, months]
  );
  return result.rows;
};

// =============================================================================
// GET SUPPLIER RISK SCORE HISTORY (for trend sparklines)
// =============================================================================

const getSupplierRiskHistory = async (supplierId) => {
  const result = await query(
    `SELECT
      scoring_date,
      risk_score,
      risk_category,
      failure_probability_30d,
      trend_direction,
      score_delta
    FROM supplier_risk_scores
    WHERE supplier_id = $1
    ORDER BY scoring_date ASC`,
    [supplierId]
  );
  return result.rows;
};

// =============================================================================
// GET SUPPLIER RISK EVENTS
// =============================================================================

const getSupplierRiskEvents = async (supplierId, limit = 20) => {
  const result = await query(
    `SELECT
      event_id,
      event_date,
      event_type,
      severity,
      impact_score,
      description,
      financial_impact_usd,
      resolution_date,
      is_resolved
    FROM risk_events
    WHERE supplier_id = $1
    ORDER BY event_date DESC
    LIMIT $2`,
    [supplierId, limit]
  );
  return result.rows;
};

// =============================================================================
// GET SUPPLIER DEPENDENCIES (for React Flow graph)
// Returns both upstream (parents) and downstream (children) edges
// =============================================================================

const getSupplierDependencies = async (supplierId) => {
  // Edges where this supplier is the parent (it depends on these children)
  const downstreamResult = await query(
    `SELECT
      sd.dependency_id,
      sd.child_supplier_id  AS connected_supplier_id,
      s.supplier_name       AS connected_name,
      s.country_code        AS connected_country,
      s.industry            AS connected_industry,
      s.tier                AS connected_tier,
      srs.risk_score        AS connected_risk_score,
      srs.risk_category     AS connected_risk_category,
      sd.dependency_type,
      sd.dependency_strength,
      sd.is_critical_path,
      sd.annual_value_usd,
      'downstream'          AS direction
    FROM supplier_dependencies sd
    JOIN suppliers s ON s.supplier_id = sd.child_supplier_id
    LEFT JOIN LATERAL (
      SELECT risk_score, risk_category FROM supplier_risk_scores
      WHERE supplier_id = sd.child_supplier_id ORDER BY scoring_date DESC LIMIT 1
    ) srs ON TRUE
    WHERE sd.parent_supplier_id = $1`,
    [supplierId]
  );

  // Edges where this supplier is the child (these parents depend on it)
  const upstreamResult = await query(
    `SELECT
      sd.dependency_id,
      sd.parent_supplier_id AS connected_supplier_id,
      s.supplier_name       AS connected_name,
      s.country_code        AS connected_country,
      s.industry            AS connected_industry,
      s.tier                AS connected_tier,
      srs.risk_score        AS connected_risk_score,
      srs.risk_category     AS connected_risk_category,
      sd.dependency_type,
      sd.dependency_strength,
      sd.is_critical_path,
      sd.annual_value_usd,
      'upstream'            AS direction
    FROM supplier_dependencies sd
    JOIN suppliers s ON s.supplier_id = sd.parent_supplier_id
    LEFT JOIN LATERAL (
      SELECT risk_score, risk_category FROM supplier_risk_scores
      WHERE supplier_id = sd.parent_supplier_id ORDER BY scoring_date DESC LIMIT 1
    ) srs ON TRUE
    WHERE sd.child_supplier_id = $1`,
    [supplierId]
  );

  return {
    downstream: downstreamResult.rows,
    upstream: upstreamResult.rows,
  };
};

// =============================================================================
// GET ALTERNATIVE SUPPLIER RECOMMENDATIONS
// =============================================================================

const getAlternativeRecommendations = async (supplierId, limit = 5) => {
  const result = await query(
    `SELECT
      r.recommendation_id,
      r.alternative_supplier_id,
      s.supplier_name,
      s.supplier_code,
      s.country_code,
      c.country_name,
      s.industry,
      s.tier,
      srs.risk_score        AS alt_risk_score,
      srs.risk_category     AS alt_risk_category,
      r.similarity_score,
      r.overall_recommendation_score,
      r.rank,
      r.industry_match,
      r.region_match,
      r.risk_score_better,
      r.estimated_onboarding_weeks,
      r.estimated_transition_cost_usd,
      r.transition_risk,
      r.recommendation_reason
    FROM alternative_supplier_recommendations r
    JOIN suppliers s ON s.supplier_id = r.alternative_supplier_id
    LEFT JOIN countries c ON c.country_code = s.country_code
    LEFT JOIN LATERAL (
      SELECT risk_score, risk_category FROM supplier_risk_scores
      WHERE supplier_id = r.alternative_supplier_id ORDER BY scoring_date DESC LIMIT 1
    ) srs ON TRUE
    WHERE r.source_supplier_id = $1
    ORDER BY r.rank ASC
    LIMIT $2`,
    [supplierId, limit]
  );
  return result.rows;
};

// =============================================================================
// GET SUPPLIER SHAP EXPLANATION (for Explainability Panel)
// =============================================================================

const getSupplierSHAP = async (supplierId) => {
  const result = await query(
    `SELECT
      shap_values,
      explanation_text,
      risk_score,
      risk_category,
      scoring_date,
      model_confidence
    FROM supplier_risk_scores
    WHERE supplier_id = $1
    ORDER BY scoring_date DESC
    LIMIT 1`,
    [supplierId]
  );
  if (result.rows.length === 0) throw createError(404, 'No risk score found for this supplier');

  const row = result.rows[0];
  const shapValues = typeof row.shap_values === 'string'
    ? JSON.parse(row.shap_values)
    : row.shap_values;

  // Sort by absolute value — most impactful features first
  const sortedDrivers = Object.entries(shapValues)
    .map(([feature, value]) => ({ feature, value: parseFloat(value) }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .slice(0, 10);

  const totalAbsShap = sortedDrivers.reduce((sum, d) => sum + Math.abs(d.value), 0);
  const driversWithPct = sortedDrivers.map(d => ({
    ...d,
    contribution_pct: totalAbsShap > 0
      ? parseFloat(((Math.abs(d.value) / totalAbsShap) * 100).toFixed(1))
      : 0,
    direction: d.value > 0 ? 'risk_increasing' : 'risk_decreasing',
    feature_label: d.feature.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
  }));

  return {
    supplier_id: supplierId,
    risk_score: row.risk_score,
    risk_category: row.risk_category,
    scoring_date: row.scoring_date,
    model_confidence: row.model_confidence,
    explanation_text: row.explanation_text,
    shap_drivers: driversWithPct,
  };
};

// =============================================================================
// BUILD RISK CONTEXT OBJECT
// Used by both the API and the Copilot service to assemble supplier context
// =============================================================================

const buildSupplierRiskContext = async (supplierId) => {
  const [supplier, history, events, recommendations, shap] = await Promise.all([
    getSupplierById(supplierId),
    getSupplierHistory(supplierId, 12), // last 12 months for context
    getSupplierRiskEvents(supplierId, 5),
    getAlternativeRecommendations(supplierId, 3),
    getSupplierSHAP(supplierId).catch(() => null),
  ]);

  return {
    supplier,
    recent_performance: history,
    recent_events: events,
    alternatives: recommendations,
    shap_explanation: shap,
  };
};

module.exports = {
  getSuppliers,
  getSupplierById,
  getSupplierHistory,
  getSupplierRiskHistory,
  getSupplierRiskEvents,
  getSupplierDependencies,
  getAlternativeRecommendations,
  getSupplierSHAP,
  buildSupplierRiskContext,
  cache,
};
