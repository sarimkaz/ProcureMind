// =============================================================================
// backend/src/routes/report.routes.js  (Phase 5 — hardened version)
// Executive Report Generator with fallback if OpenAI fails.
// Replace your existing report.routes.js with this file.
// =============================================================================

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { authenticate } = require('../middleware/auth');
const { query: dbQuery } = require('../../config/db');
const { getExecutiveSummary } = require('../services/dashboard.service');
const { createError } = require('../middleware/errorHandler');

const router = express.Router();
router.use(authenticate);

// Fallback report templates — used if OpenAI is unavailable
const buildFallbackReport = (reportType, data) => {
  const k = data.portfolio_summary || {};
  const critical = data.top_critical_suppliers || [];
  const geo = data.active_geopolitical_events || [];

  const fmt$ = n => n >= 1e6 ? `$${(n/1e6).toFixed(1)}M` : `$${(n/1e3).toFixed(0)}K`;

  if (reportType === 'RiskBrief') {
    return `EXECUTIVE RISK INTELLIGENCE BRIEF
${data.report_date}

PORTFOLIO OVERVIEW
Total active suppliers: ${k.total_active_suppliers || 'N/A'}
Critical: ${k.critical_suppliers || 0}  |  High: ${k.high_risk_suppliers || 0}  |  Medium: ${k.medium_risk_suppliers || 0}  |  Low: ${k.low_risk_suppliers || 0}
Average portfolio risk score: ${k.avg_portfolio_risk ? (k.avg_portfolio_risk * 100).toFixed(1) + '%' : 'N/A'}
Spend at risk (Critical + High): ${k.spend_at_risk_usd ? fmt$(k.spend_at_risk_usd) : 'N/A'}

HIGHEST-RISK SUPPLIERS
${critical.slice(0, 5).map((s, i) => `${i+1}. ${s.supplier_name} (${s.country_code}, ${s.industry}) — Risk: ${(s.risk_score*100).toFixed(0)}, ${s.risk_category}, Failure probability 30d: ${(s.failure_probability_30d*100).toFixed(0)}%`).join('\n')}

GEOPOLITICAL FACTORS
${geo.length ? geo.slice(0, 4).map(e => `• ${e.event_name} (${e.event_type}) — Risk delta +${(e.risk_score_delta*100).toFixed(0)} pts. ${e.description}`).join('\n') : 'No active geopolitical events currently tracked.'}

RECOMMENDED ACTIONS
1. Escalate all Critical-rated single-source suppliers to executive review this week.
2. Initiate dual-sourcing qualification for suppliers in geopolitically exposed regions.
3. Schedule supplier performance reviews for all suppliers showing "Worsening" trend direction.
4. Review and update contingency procurement plans for suppliers in sanctioned or conflict-affected countries.

This report was generated using portfolio risk data. AI narrative generation was unavailable; this is a structured data summary.`;
  }

  // WeeklySummary / SupplierAudit fallback
  return `WEEKLY PROCUREMENT RISK SUMMARY
${data.report_date}

KEY METRICS THIS WEEK
• ${k.critical_suppliers || 0} suppliers rated Critical
• ${k.high_risk_suppliers || 0} suppliers rated High risk
• ${fmt$(k.spend_at_risk_usd || 0)} total spend at risk
• ${data.alerts_count?.open_alerts || 0} open early warning alerts (${data.alerts_count?.critical_alerts || 0} high-probability)

TOP CONCERNS
${critical.slice(0, 3).map((s, i) => `${i+1}. ${s.supplier_name} — ${s.risk_category} risk, ${s.trend_direction || 'Stable'} trend`).join('\n')}

SUPPLIERS REQUIRING IMMEDIATE ACTION
${(data.top_worsening || []).slice(0, 3).map(s => `• ${s.supplier_name} (${s.country_code}) — risk increasing, now ${s.risk_category}`).join('\n') || 'None flagged this week.'}

RECOMMENDED ACTIONS FOR NEXT WEEK
1. Review all open early warning alerts with procurement leads
2. Confirm contingency plans for top 3 critical suppliers
3. Schedule check-ins with suppliers showing deteriorating trends

This report was generated using live portfolio data. AI narrative generation was temporarily unavailable; this is a structured data summary.`;
};

// POST /api/reports/generate
router.post('/generate', async (req, res, next) => {
  try {
    const { report_type = 'WeeklySummary' } = req.body;
    const validTypes = ['WeeklySummary', 'RiskBrief', 'SupplierAudit'];
    if (!validTypes.includes(report_type)) {
      throw createError(400, `Invalid report_type. Choose: ${validTypes.join(', ')}`);
    }

    const summary = await getExecutiveSummary();

    const criticalResult = await dbQuery(`
      SELECT s.supplier_name, s.country_code, s.industry,
             srs.risk_score, srs.risk_category, srs.failure_probability_30d,
             srs.trend_direction, srs.explanation_text
      FROM supplier_risk_scores srs
      JOIN suppliers s ON s.supplier_id = srs.supplier_id
      WHERE srs.risk_category IN ('Critical','High')
        AND srs.scoring_date = (SELECT MAX(scoring_date) FROM supplier_risk_scores)
        AND s.is_active = TRUE
      ORDER BY srs.risk_score DESC LIMIT 10
    `);

    const geoResult = await dbQuery(`
      SELECT event_name, event_type, affected_countries, risk_score_delta, description, is_active
      FROM geopolitical_events WHERE is_active = TRUE ORDER BY risk_score_delta DESC
    `);

    const reportData = {
      portfolio_summary:          summary.kpis,
      top_critical_suppliers:     criticalResult.rows,
      active_geopolitical_events: geoResult.rows,
      industry_breakdown:         summary.industry_breakdown,
      alerts_count:                summary.alerts,
      top_worsening:               summary.top_worsening,
      report_date:                 new Date().toISOString().split('T')[0],
    };

    let content, tokensUsed = 0, usedFallback = false;

    try {
      const { generateExecutiveReport } = require('../services/copilot.service');
      const generated = await generateExecutiveReport(report_type, reportData);
      content = generated.content;
      tokensUsed = generated.tokens_used;
    } catch (aiError) {
      console.warn(`[REPORTS] OpenAI failed: ${aiError.message} — using fallback template`);
      content = buildFallbackReport(report_type, reportData);
      usedFallback = true;
    }

    const reportId = uuidv4();
    const title = `${report_type} — ${new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`;

    await dbQuery(`
      INSERT INTO executive_reports (
        report_id, report_type, report_title, generated_by,
        report_content, key_metrics_snapshot, tokens_used, is_published
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE)
    `, [reportId, report_type, title, req.user.userId, content, JSON.stringify(summary.kpis), tokensUsed]);

    res.status(201).json({
      report_id:    reportId,
      report_type,
      title,
      content,
      tokens_used:  tokensUsed,
      generated_at: new Date().toISOString(),
      _fallback:    usedFallback,
    });
  } catch (err) { next(err); }
});

// GET /api/reports
router.get('/', async (req, res, next) => {
  try {
    const result = await dbQuery(`
      SELECT report_id, report_type, report_title, generated_at, tokens_used, is_published
      FROM executive_reports ORDER BY generated_at DESC LIMIT 20
    `);
    res.json({ reports: result.rows });
  } catch (err) { next(err); }
});

// GET /api/reports/:id
router.get('/:id', async (req, res, next) => {
  try {
    const result = await dbQuery(`SELECT * FROM executive_reports WHERE report_id = $1`, [req.params.id]);
    if (!result.rows.length) throw createError(404, 'Report not found');
    res.json(result.rows[0]);
  } catch (err) { next(err); }
});

module.exports = router;
