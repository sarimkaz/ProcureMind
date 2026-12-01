// =============================================================================
// services/dashboard.service.js — Executive Dashboard Data
// =============================================================================

const { query } = require('../../config/db');
const NodeCache = require('node-cache');

const dashCache = new NodeCache({
  stdTTL: parseInt(process.env.CACHE_DASHBOARD_TTL || '60'),
  checkperiod: 30,
});

/**
 * Executive KPI summary — powers the top dashboard cards.
 * Cached aggressively (60s) since it aggregates across all 7,500 suppliers.
 */
const getExecutiveSummary = async () => {
  const cacheKey = 'executive_summary';
  const cached = dashCache.get(cacheKey);
  if (cached) return cached;

  const result = await query(`SELECT * FROM v_executive_summary`);
  const summary = result.rows[0];

  // Additional spend breakdown by risk category
  const spendResult = await query(`
    SELECT
      srs.risk_category,
      COUNT(*)                         AS supplier_count,
      ROUND(SUM(s.annual_spend_usd)::NUMERIC, 0) AS total_spend_usd,
      ROUND(AVG(srs.risk_score)::NUMERIC, 4)     AS avg_risk_score
    FROM supplier_risk_scores srs
    JOIN suppliers s ON s.supplier_id = srs.supplier_id
    WHERE srs.scoring_date = (SELECT MAX(scoring_date) FROM supplier_risk_scores)
      AND s.is_active = TRUE
    GROUP BY srs.risk_category
    ORDER BY avg_risk_score DESC
  `);

  // Top 5 suppliers worsening fastest
  const worseningResult = await query(`
    SELECT
      s.supplier_id,
      s.supplier_name,
      s.supplier_code,
      s.country_code,
      s.industry,
      s.tier,
      srs.risk_score,
      srs.risk_category,
      srs.score_delta,
      srs.failure_probability_30d
    FROM supplier_risk_scores srs
    JOIN suppliers s ON s.supplier_id = srs.supplier_id
    WHERE srs.trend_direction = 'Worsening'
      AND srs.scoring_date = (SELECT MAX(scoring_date) FROM supplier_risk_scores)
      AND s.is_active = TRUE
    ORDER BY srs.score_delta DESC NULLS LAST
    LIMIT 5
  `);

  // Open early warning alerts count
  const alertResult = await query(`
    SELECT COUNT(*) AS open_alerts,
           COUNT(*) FILTER (WHERE deterioration_probability > 0.8) AS critical_alerts
    FROM early_warning_signals
    WHERE alert_status = 'Open'
  `);

  // Industry risk breakdown
  const industryResult = await query(`
    SELECT
      s.industry,
      COUNT(*) AS supplier_count,
      ROUND(AVG(srs.risk_score)::NUMERIC, 3) AS avg_risk_score,
      COUNT(*) FILTER (WHERE srs.risk_category IN ('Critical','High')) AS at_risk_count
    FROM supplier_risk_scores srs
    JOIN suppliers s ON s.supplier_id = srs.supplier_id
    WHERE srs.scoring_date = (SELECT MAX(scoring_date) FROM supplier_risk_scores)
      AND s.is_active = TRUE
    GROUP BY s.industry
    ORDER BY avg_risk_score DESC
  `);

  const data = {
    kpis: summary,
    spend_by_risk: spendResult.rows,
    top_worsening: worseningResult.rows,
    alerts: alertResult.rows[0],
    industry_breakdown: industryResult.rows,
    generated_at: new Date().toISOString(),
  };

  dashCache.set(cacheKey, data);
  return data;
};

/**
 * Country risk heat map data — portfolio risk aggregated by country.
 */
const getCountryRiskData = async () => {
  const cacheKey = 'country_risk_map';
  const cached = dashCache.get(cacheKey);
  if (cached) return cached;

  const result = await query(`
    SELECT
      c.country_code,
      c.country_name,
      c.region,
      c.base_risk_score,
      c.political_stability,
      c.logistics_index,
      c.currency_volatility,
      c.active_sanctions,
      c.active_tariff_flag,
      COUNT(DISTINCT s.supplier_id)                                AS supplier_count,
      ROUND(AVG(srs.risk_score)::NUMERIC, 3)                       AS avg_supplier_risk,
      ROUND(SUM(s.annual_spend_usd)::NUMERIC, 0)                   AS total_spend_usd,
      COUNT(*) FILTER (WHERE srs.risk_category = 'Critical')       AS critical_suppliers,
      COUNT(*) FILTER (WHERE srs.risk_category = 'High')           AS high_risk_suppliers,
      ROUND(
        (c.base_risk_score * 0.4 + COALESCE(AVG(srs.risk_score), c.base_risk_score) * 0.6)::NUMERIC, 3
      ) AS composite_country_risk
    FROM countries c
    LEFT JOIN suppliers s ON s.country_code = c.country_code AND s.is_active = TRUE
    LEFT JOIN LATERAL (
      SELECT risk_score, risk_category
      FROM supplier_risk_scores
      WHERE supplier_id = s.supplier_id
      ORDER BY scoring_date DESC LIMIT 1
    ) srs ON TRUE
    GROUP BY c.country_code, c.country_name, c.region, c.base_risk_score,
             c.political_stability, c.logistics_index, c.currency_volatility,
             c.active_sanctions, c.active_tariff_flag
    ORDER BY composite_country_risk DESC
  `);

  const data = { countries: result.rows, generated_at: new Date().toISOString() };
  dashCache.set(cacheKey, data);
  return data;
};

/**
 * Portfolio risk trend — monthly avg risk score over past 12 months.
 * Powers the main trend chart on the executive dashboard.
 */
const getPortfolioRiskTrend = async () => {
  const cacheKey = 'portfolio_trend';
  const cached = dashCache.get(cacheKey);
  if (cached) return cached;

  const result = await query(`
    SELECT
      sp.period_year,
      sp.period_month,
      TO_DATE(sp.period_year::TEXT || '-' || LPAD(sp.period_month::TEXT,2,'0') || '-01','YYYY-MM-DD') AS period_date,
      ROUND(AVG(sp.delay_rate)::NUMERIC, 4)                AS avg_delay_rate,
      ROUND(AVG(sp.defect_rate)::NUMERIC, 4)               AS avg_defect_rate,
      ROUND(AVG(sp.composite_performance_score)::NUMERIC, 4) AS avg_performance_score,
      ROUND(AVG(sp.capacity_utilization)::NUMERIC, 4)      AS avg_capacity_util,
      COUNT(DISTINCT sp.supplier_id)                       AS active_suppliers
    FROM supplier_performance sp
    WHERE (sp.period_year, sp.period_month) >= (2023, 1)
    GROUP BY sp.period_year, sp.period_month
    ORDER BY sp.period_year ASC, sp.period_month ASC
  `);

  const data = { trend: result.rows, generated_at: new Date().toISOString() };
  dashCache.set(cacheKey, data);
  return data;
};

/**
 * Supplier cluster distribution — for the segmentation chart.
 */
const getClusterDistribution = async () => {
  const result = await query(`
    SELECT
      sc.cluster_label,
      sc.cluster_id,
      COUNT(*) AS supplier_count,
      ROUND(AVG(srs.risk_score)::NUMERIC, 3) AS avg_risk_score,
      ROUND(SUM(s.annual_spend_usd)::NUMERIC, 0) AS total_spend_usd
    FROM supplier_clusters sc
    JOIN suppliers s ON s.supplier_id = sc.supplier_id
    LEFT JOIN LATERAL (
      SELECT risk_score FROM supplier_risk_scores
      WHERE supplier_id = sc.supplier_id ORDER BY scoring_date DESC LIMIT 1
    ) srs ON TRUE
    WHERE sc.clustering_run_date = (SELECT MAX(clustering_run_date) FROM supplier_clusters)
    GROUP BY sc.cluster_label, sc.cluster_id
    ORDER BY avg_risk_score DESC
  `);
  return result.rows;
};

module.exports = {
  getExecutiveSummary,
  getCountryRiskData,
  getPortfolioRiskTrend,
  getClusterDistribution,
};
