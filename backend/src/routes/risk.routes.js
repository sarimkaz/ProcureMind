// =============================================================================
// routes/risk.routes.js
// =============================================================================

const express  = require('express');
const crypto   = require('crypto');
const { authenticate } = require('../middleware/auth');
const { query: dbQuery } = require('../../config/db');
const { scoreSupplier }  = require('../services/ml.service');
const { buildSupplierRiskContext } = require('../services/supplier.service');
const { createError } = require('../middleware/errorHandler');
const { scoreSupplierWithFallback } = require('../middleware/fallback');
const multer = require('multer');
const csv = require('csv-parser');
const fs = require('fs');
const upload = multer({ dest: 'uploads/' });

const router = express.Router();
router.use(authenticate);

// GET /api/risk/critical
router.get('/critical', async (req, res, next) => {
  try {
    const limit = parseInt(req.query.limit) || 25;
    const result = await dbQuery(`
      SELECT
        s.supplier_id, s.supplier_name, s.supplier_code,
        s.country_code, c.country_name, s.industry, s.tier,
        s.is_single_source, s.is_strategic, s.annual_spend_usd,
        s.dependency_score,
        srs.risk_score, srs.risk_category,
        srs.failure_probability_30d, srs.failure_probability_90d,
        srs.trend_direction, srs.score_delta, srs.explanation_text
      FROM supplier_risk_scores srs
      JOIN suppliers s ON s.supplier_id = srs.supplier_id
      JOIN countries c ON c.country_code = s.country_code
      WHERE srs.risk_category = 'Critical'
        AND srs.scoring_date = (SELECT MAX(scoring_date) FROM supplier_risk_scores)
        AND s.is_active = TRUE
      ORDER BY srs.risk_score DESC
      LIMIT $1
    `, [limit]);
    res.json({ suppliers: result.rows, count: result.rows.length });
  } catch (err) { next(err); }
});

// GET /api/risk/high
router.get('/high', async (req, res, next) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const result = await dbQuery(`
      SELECT
        s.supplier_id, s.supplier_name, s.supplier_code,
        s.country_code, c.country_name, s.industry, s.tier,
        s.is_single_source, s.annual_spend_usd,
        srs.risk_score, srs.risk_category,
        srs.failure_probability_30d, srs.trend_direction
      FROM supplier_risk_scores srs
      JOIN suppliers s ON s.supplier_id = srs.supplier_id
      JOIN countries c ON c.country_code = s.country_code
      WHERE srs.risk_category = 'High'
        AND srs.scoring_date = (SELECT MAX(scoring_date) FROM supplier_risk_scores)
        AND s.is_active = TRUE
      ORDER BY srs.risk_score DESC
      LIMIT $1
    `, [limit]);
    res.json({ suppliers: result.rows, count: result.rows.length });
  } catch (err) { next(err); }
});

// POST /api/risk/score
// On-demand live scoring via inference.py
router.post('/score', async (req, res, next) => {
  try {
    const { supplier_id } = req.body;
    if (!supplier_id) throw createError(400, 'supplier_id required');

    const ctx   = await buildSupplierRiskContext(supplier_id);
    const s     = ctx.supplier;
    const perf  = ctx.recent_performance;
    const latest = perf[perf.length - 1] || {};
    const p3    = perf.slice(-3);
    const p6    = perf.slice(-6);

    const avg = (arr, key) =>
      arr.length ? arr.reduce((sum, r) => sum + parseFloat(r[key] || 0), 0) / arr.length : 0;

    const supplierData = {
      supplier_id:              s.supplier_id,
      country_code:             s.country_code,
      industry:                 s.industry,
      tier:                     s.tier,
      dependency_score:         parseFloat(s.dependency_score || 0.5),
      is_single_source:         s.is_single_source,
      is_strategic:             s.is_strategic,
      annual_spend_usd:         parseFloat(s.annual_spend_usd || 0),
      lead_time_days_avg:       parseFloat(s.lead_time_days_avg || 30),
      supplier_age_years:       5,
      delay_rate:               parseFloat(latest.delay_rate || 0),
      defect_rate:              parseFloat(latest.defect_rate || 0),
      quality_score:            parseFloat(latest.quality_score || 0.8),
      composite_performance_score: parseFloat(latest.composite_performance_score || 0.75),
      capacity_utilization:     parseFloat(latest.capacity_utilization || 0.6),
      compliance_score:         parseFloat(latest.compliance_score || 0.9),
      invoice_accuracy_rate:    parseFloat(latest.invoice_accuracy_rate || 0.97),
      avg_delay_days:           parseFloat(latest.avg_delay_days || 0),
      actual_lead_time_days:    parseFloat(latest.actual_lead_time_days || s.lead_time_days_avg || 30),
      contracted_lead_time:     parseFloat(latest.contracted_lead_time || s.lead_time_days_avg || 30),
      response_time_hours:      parseFloat(latest.response_time_hours || 24),
      delay_rate_3m_avg:        avg(p3, 'delay_rate'),
      delay_rate_6m_avg:        avg(p6, 'delay_rate'),
      defect_rate_3m_avg:       avg(p3, 'defect_rate'),
      defect_rate_6m_avg:       avg(p6, 'defect_rate'),
      quality_score_3m_avg:     avg(p3, 'quality_score'),
      composite_performance_score_3m_avg: avg(p3, 'composite_performance_score'),
      composite_performance_score_6m_avg: avg(p6, 'composite_performance_score'),
      capacity_utilization_3m_avg: avg(p3, 'capacity_utilization'),
      delay_rate_3m_std:        0,
      delay_rate_trend_slope:   0,
      defect_rate_trend_slope:  0,
      perf_score_trend_slope:   0,
      consecutive_high_delay_months: 0,
      delay_rate_mom_delta:     0,
      defect_rate_mom_delta:    0,
      period_month:             new Date().getMonth() + 1,
      period_year:              new Date().getFullYear(),
    };

    const mlResult = await scoreSupplier(supplierData);
    res.json({ supplier_id, live_score: mlResult });
  } catch (err) { next(err); }
});

// POST /api/risk/live-rescore
router.post('/live-rescore', async (req, res, next) => {
  try {
    const { supplier_id, overrides = {} } = req.body;
    if (!supplier_id) throw createError(400, 'supplier_id required');

    const ctx = await buildSupplierRiskContext(supplier_id);
    const s = ctx.supplier;
    const perf = ctx.recent_performance;
    const latest = perf[perf.length - 1] || {};
    const p3 = perf.slice(-3);
    const p6 = perf.slice(-6);
    const avg = (arr, key) =>
      arr.length ? arr.reduce((sum, r) => sum + parseFloat(r[key] || 0), 0) / arr.length : 0;

    const baseFeatures = {
      supplier_id:           s.supplier_id,
      country_code:          s.country_code,
      industry:               s.industry,
      tier:                   s.tier,
      dependency_score:       parseFloat(s.dependency_score || 0.5),
      is_single_source:       s.is_single_source,
      is_strategic:           s.is_strategic,
      annual_spend_usd:       parseFloat(s.annual_spend_usd || 0),
      lead_time_days_avg:     parseFloat(s.lead_time_days_avg || 30),
      supplier_age_years:     5,
      delay_rate:             parseFloat(latest.delay_rate || 0),
      defect_rate:            parseFloat(latest.defect_rate || 0),
      quality_score:          parseFloat(latest.quality_score || 0.8),
      composite_performance_score: parseFloat(latest.composite_performance_score || 0.75),
      capacity_utilization:   parseFloat(latest.capacity_utilization || 0.6),
      compliance_score:       parseFloat(latest.compliance_score || 0.9),
      invoice_accuracy_rate:  parseFloat(latest.invoice_accuracy_rate || 0.97),
      avg_delay_days:         parseFloat(latest.avg_delay_days || 0),
      actual_lead_time_days:  parseFloat(latest.actual_lead_time_days || s.lead_time_days_avg || 30),
      contracted_lead_time:   parseFloat(latest.contracted_lead_time || s.lead_time_days_avg || 30),
      response_time_hours:    parseFloat(latest.response_time_hours || 24),
      delay_rate_3m_avg:      avg(p3, 'delay_rate'),
      delay_rate_6m_avg:      avg(p6, 'delay_rate'),
      defect_rate_3m_avg:     avg(p3, 'defect_rate'),
      defect_rate_6m_avg:     avg(p6, 'defect_rate'),
      quality_score_3m_avg:   avg(p3, 'quality_score'),
      composite_performance_score_3m_avg: avg(p3, 'composite_performance_score'),
      composite_performance_score_6m_avg: avg(p6, 'composite_performance_score'),
      capacity_utilization_3m_avg: avg(p3, 'capacity_utilization'),
      delay_rate_3m_std:      0,
      delay_rate_trend_slope: 0,
      defect_rate_trend_slope: 0,
      perf_score_trend_slope: 0,
      consecutive_high_delay_months: 0,
      delay_rate_mom_delta:   0,
      defect_rate_mom_delta:  0,
      period_month:           new Date().getMonth() + 1,
      period_year:            new Date().getFullYear(),
    };

    const baselineResult = await scoreSupplierWithFallback(supplier_id, baseFeatures);
    const overriddenFeatures = { ...baseFeatures, ...overrides };

    if (overrides.delay_rate !== undefined) {
      overriddenFeatures.delay_rate_3m_avg = (overriddenFeatures.delay_rate_3m_avg * 2 + overrides.delay_rate) / 3;
      overriddenFeatures.delay_rate_trend_slope = overrides.delay_rate - baseFeatures.delay_rate;
      overriddenFeatures.delay_rate_mom_delta = overrides.delay_rate - baseFeatures.delay_rate;
    }
    if (overrides.defect_rate !== undefined) {
      overriddenFeatures.defect_rate_3m_avg = (overriddenFeatures.defect_rate_3m_avg * 2 + overrides.defect_rate) / 3;
      overriddenFeatures.defect_rate_trend_slope = overrides.defect_rate - baseFeatures.defect_rate;
      overriddenFeatures.defect_rate_mom_delta = overrides.defect_rate - baseFeatures.defect_rate;
    }
    if (overrides.capacity_utilization !== undefined) {
      overriddenFeatures.capacity_utilization_3m_avg =
        (overriddenFeatures.capacity_utilization_3m_avg * 2 + overrides.capacity_utilization) / 3;
    }

    const liveResult = await scoreSupplierWithFallback(supplier_id, overriddenFeatures);

    res.json({
      supplier_id,
      supplier_name: s.supplier_name,
      baseline: baselineResult,
      live:     liveResult,
      overrides_applied: overrides,
      risk_score_delta: parseFloat((liveResult.risk_score - baselineResult.risk_score).toFixed(4)),
      category_changed: liveResult.risk_category !== baselineResult.risk_category,
    });
  } catch (err) { next(err); }
});

// POST /api/risk/upload-csv
router.post('/upload-csv', upload.single('file'), async (req, res, next) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  const results = [];

  // Fetch template row directly from DB for default fallback properties
  let template = null;
  try {
    const dbSample = await dbQuery(`SELECT * FROM suppliers LIMIT 1`);
    if (dbSample.rows.length > 0) template = dbSample.rows[0];
  } catch (e) {
    console.warn('Could not fetch template supplier row:', e.message);
  }

  // 1. Parse the CSV file
  fs.createReadStream(req.file.path)
    .pipe(csv())
    .on('data', (data) => results.push(data))
    .on('end', async () => {
      try {
        let scoredCount = 0;

        // 2. Loop through the uploaded rows
        for (const row of results) {
          const supplierId = crypto.randomUUID();

          // Prepare data for ML Model
          const mlFeatures = {
            supplier_id: supplierId,
            country_code: row.country_code || template?.country_code || 'US',
            industry: template?.industry || 'Electronics',
            tier: 1,
            annual_spend_usd: parseFloat(row.annual_spend_usd) || 500000,
            delay_rate: parseFloat(row.delay_rate) || 0,
            defect_rate: parseFloat(row.defect_rate) || 0,
            capacity_utilization: parseFloat(row.capacity_utilization) || 0.7,
            quality_score: parseFloat(row.quality_score) || 0.8,
            compliance_score: parseFloat(row.compliance_score) || 0.9,
            delay_rate_3m_avg: parseFloat(row.delay_rate) || 0,
            defect_rate_3m_avg: parseFloat(row.defect_rate) || 0,
            quality_score_3m_avg: parseFloat(row.quality_score) || 0.8,
            capacity_utilization_3m_avg: parseFloat(row.capacity_utilization) || 0.7,
            dependency_score: 0.5,
            lead_time_days_avg: 30,
            composite_performance_score: 0.8,
          };

          // 3. Score via ML Model
          const mlResult = await scoreSupplierWithFallback(supplierId, mlFeatures);

          // 4. UPSERT STATEMENT (Safely updates duplicates if uploaded again)
          if (template) {
            const supplierCode = row.supplier_id || `NEW-${Math.floor(Math.random() * 10000)}`;
            const supplierName = row.supplier_name || `Company B Supplier (${row.supplier_id || 'New'})`;

            const rowToInsert = {
              ...template,
              supplier_id: supplierId,
              supplier_code: supplierCode,
              supplier_name: supplierName,
              country_code: row.country_code || template.country_code,
              annual_spend_usd: parseFloat(row.annual_spend_usd) || template.annual_spend_usd || 500000,
              is_active: true
            };

            const keys = Object.keys(rowToInsert);
            const cols = keys.join(', ');
            const placeholders = keys.map((k, idx) => {
              if (k === 'industry') return `$${idx + 1}::industry_enum`;
              if (k === 'tier') return `$${idx + 1}::supplier_tier_enum`;
              return `$${idx + 1}`;
            }).join(', ');

            const values = keys.map(k => rowToInsert[k]);

            await dbQuery(`
              INSERT INTO suppliers (${cols})
              VALUES (${placeholders})
              ON CONFLICT (supplier_code) DO UPDATE 
              SET annual_spend_usd = EXCLUDED.annual_spend_usd,
                  supplier_name = EXCLUDED.supplier_name
            `, values);
          } else {
            await dbQuery(`
              INSERT INTO suppliers (supplier_id, supplier_code, supplier_name, country_code, is_active)
              VALUES ($1, $2, $3, $4, TRUE)
              ON CONFLICT (supplier_code) DO NOTHING
            `, [
              supplierId,
              row.supplier_id || `NEW-${Math.floor(Math.random() * 10000)}`,
              row.supplier_name || `Company B Supplier (${row.supplier_id || 'New'})`,
              row.country_code || 'US'
            ]);
          }

          // B. Insert the new ML risk scores
          await dbQuery(`
            INSERT INTO supplier_risk_scores (supplier_id, risk_score, risk_category, failure_probability_30d, failure_probability_90d, explanation_text, scoring_date)
            VALUES ($1, $2, $3, $4, $5, $6, NOW())
          `, [
            supplierId,
            mlResult.risk_score,
            mlResult.risk_category,
            mlResult.failure_probability_30d || 0.05,
            mlResult.failure_probability_90d || 0.10,
            mlResult.explanation_text || 'Scored via Bulk Data Ingestion'
          ]);

          scoredCount++;
        }

        // Clean up temporary file
        if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);

        res.json({ 
          message: 'Data successfully uploaded, analyzed, and saved to database', 
          records_processed: scoredCount 
        });
      } catch (err) {
        if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        next(err);
      }
    });
});

module.exports = router;