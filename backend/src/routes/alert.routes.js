// =============================================================================
// routes/alert.routes.js
// =============================================================================

const express = require('express');
const { authenticate } = require('../middleware/auth');
const { query: dbQuery } = require('../../config/db');
const { createError } = require('../middleware/errorHandler');

const router = express.Router();
router.use(authenticate);

// GET /api/alerts
router.get('/', async (req, res, next) => {
  try {
    const status = req.query.status || 'Open';
    const limit  = parseInt(req.query.limit) || 50;

    const result = await dbQuery(`
      SELECT
        ews.warning_id, ews.detected_date, ews.signal_type,
        ews.deterioration_probability, ews.predicted_risk_category,
        ews.predicted_timeframe_days, ews.primary_signal,
        ews.secondary_signal, ews.tertiary_signal, ews.alert_status,
        ews.acknowledged_at, ews.notes,
        s.supplier_id, s.supplier_name, s.supplier_code,
        s.country_code, c.country_name, s.industry, s.tier,
        s.is_single_source, s.annual_spend_usd,
        srs.risk_score, srs.risk_category
      FROM early_warning_signals ews
      JOIN suppliers s ON s.supplier_id = ews.supplier_id
      LEFT JOIN countries c ON c.country_code = s.country_code
      LEFT JOIN LATERAL (
        SELECT risk_score, risk_category FROM supplier_risk_scores
        WHERE supplier_id = ews.supplier_id ORDER BY scoring_date DESC LIMIT 1
      ) srs ON TRUE
      WHERE ews.alert_status = $1
      ORDER BY ews.deterioration_probability DESC
      LIMIT $2
    `, [status, limit]);

    res.json({ alerts: result.rows, count: result.rows.length, status });
  } catch (err) { next(err); }
});

// PATCH /api/alerts/:id/acknowledge
router.patch('/:id/acknowledge', async (req, res, next) => {
  try {
    const result = await dbQuery(`
      UPDATE early_warning_signals
      SET alert_status    = 'Acknowledged',
          acknowledged_by  = $1,
          acknowledged_at  = NOW(),
          notes            = COALESCE($2, notes),
          updated_at       = NOW()
      WHERE warning_id = $3
      RETURNING warning_id, alert_status, acknowledged_at
    `, [req.user.userId, req.body.notes || null, req.params.id]);

    if (!result.rows.length) throw createError(404, 'Alert not found');
    res.json(result.rows[0]);
  } catch (err) { next(err); }
});

// PATCH /api/alerts/:id/resolve
router.patch('/:id/resolve', async (req, res, next) => {
  try {
    const result = await dbQuery(`
      UPDATE early_warning_signals
      SET alert_status = 'Resolved',
          resolved_at  = NOW(),
          notes        = COALESCE($1, notes),
          updated_at   = NOW()
      WHERE warning_id = $2
      RETURNING warning_id, alert_status, resolved_at
    `, [req.body.notes || null, req.params.id]);

    if (!result.rows.length) throw createError(404, 'Alert not found');
    res.json(result.rows[0]);
  } catch (err) { next(err); }
});

module.exports = router;