// =============================================================================
// routes/geo.routes.js — Geopolitical Events & Country Risk
// =============================================================================

const express = require('express');
const { authenticate } = require('../middleware/auth');
const { query: dbQuery } = require('../../config/db');
const { createError } = require('../middleware/errorHandler');

const router = express.Router();
router.use(authenticate);

// GET /api/geo/events
router.get('/events', async (req, res, next) => {
  try {
    const activeOnly = req.query.active !== 'false';
    const result = await dbQuery(`
      SELECT
        ge.geo_event_id, ge.event_name, ge.event_type,
        ge.affected_countries, ge.start_date, ge.end_date, ge.is_active,
        ge.risk_score_delta, ge.affected_industries,
        ge.tariff_rate_pct, ge.description,
        (
          SELECT COUNT(DISTINCT s.supplier_id)
          FROM suppliers s
          WHERE s.country_code = ANY(ge.affected_countries) AND s.is_active = TRUE
        ) AS affected_supplier_count,
        (
          SELECT COALESCE(SUM(s.annual_spend_usd), 0)
          FROM suppliers s
          WHERE s.country_code = ANY(ge.affected_countries) AND s.is_active = TRUE
        ) AS spend_exposure_usd
      FROM geopolitical_events ge
      ${activeOnly ? 'WHERE ge.is_active = TRUE' : ''}
      ORDER BY ge.risk_score_delta DESC, ge.start_date DESC
    `);
    res.json({ events: result.rows, count: result.rows.length });
  } catch (err) { next(err); }
});

// GET /api/geo/country/:code
router.get('/country/:code', async (req, res, next) => {
  try {
    const code = req.params.code.toUpperCase();

    const [countryResult, suppliersResult, historyResult, geoResult] = await Promise.all([
      dbQuery(`SELECT * FROM countries WHERE country_code = $1`, [code]),
      dbQuery(`
        SELECT
          s.supplier_id, s.supplier_name, s.supplier_code,
          s.industry, s.tier, s.annual_spend_usd,
          s.is_single_source, s.dependency_score,
          srs.risk_score, srs.risk_category, srs.trend_direction
        FROM suppliers s
        LEFT JOIN LATERAL (
          SELECT risk_score, risk_category, trend_direction
          FROM supplier_risk_scores
          WHERE supplier_id = s.supplier_id
          ORDER BY scoring_date DESC LIMIT 1
        ) srs ON TRUE
        WHERE s.country_code = $1 AND s.is_active = TRUE
        ORDER BY srs.risk_score DESC NULLS LAST
      `, [code]),
      dbQuery(`
        SELECT record_date, risk_score, political_stability, logistics_index, notes
        FROM country_risk_history
        WHERE country_code = $1
        ORDER BY record_date ASC
      `, [code]),
      dbQuery(`
        SELECT event_name, event_type, start_date, end_date,
               is_active, risk_score_delta, description
        FROM geopolitical_events
        WHERE $1 = ANY(affected_countries)
        ORDER BY start_date DESC
      `, [code]),
    ]);

    if (!countryResult.rows.length) throw createError(404, `Country ${code} not found`);

    res.json({
      country:             countryResult.rows[0],
      suppliers:           suppliersResult.rows,
      risk_history:        historyResult.rows,
      geopolitical_events: geoResult.rows,
    });
  } catch (err) { next(err); }
});

module.exports = router;
