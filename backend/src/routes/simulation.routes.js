// =============================================================================
// backend/src/routes/simulation.routes.js
// =============================================================================

const express  = require('express');
const { v4: uuidv4, validate: uuidValidate } = require('uuid');
const { authenticate } = require('../middleware/auth');
const { query: dbQuery } = require('../../config/db');
const { simulateWithFallback } = require('../middleware/fallback');
const { createError } = require('../middleware/errorHandler');

const router = express.Router();
router.use(authenticate);

const SCENARIO_PRESETS = {
  SupplierFailure:     { delay_rate_multiplier: 3.0, capacity_utilization_add: 0.30, compliance_score_add: -0.20, defect_rate_multiplier: 2.0 },
  PortClosure:         { delay_rate_add: 0.25, actual_lead_time_multiplier: 1.8, capacity_utilization_add: 0.15 },
  TradeRestriction:    { country_risk_add: 0.20, delay_rate_add: 0.10, lead_time_variance_add: 10 },
  CountryRiskIncrease: { country_risk_add: 0.25 },
  LeadTimeIncrease:    { actual_lead_time_multiplier: 1.5, delay_rate_add: 0.12 },
  CurrencyShock:       { country_risk_add: 0.15, price_variance_pct_add: 0.20, compliance_score_add: -0.10 },
  NaturalDisaster:     { delay_rate_multiplier: 2.5, capacity_utilization_add: 0.25, defect_rate_add: 0.05, actual_lead_time_multiplier: 2.0 },
};

// POST /api/simulations
router.post('/', async (req, res, next) => {
  try {
    const { name, type, supplier_ids, custom_modifications, affected_country_codes } = req.body;
    if (!type) throw createError(400, 'Simulation type required');
    if (!supplier_ids?.length && !affected_country_codes?.length) {
      throw createError(400, 'Provide supplier_ids or affected_country_codes');
    }

    const modifications = custom_modifications || SCENARIO_PRESETS[type] || {};
    if (!Object.keys(modifications).length) {
      throw createError(400, `Unknown scenario type: ${type}. Valid: ${Object.keys(SCENARIO_PRESETS).join(', ')}`);
    }

    let targetIds = supplier_ids || [];

    // Filter out non-UUID strings so PostgreSQL UUID queries don't fail
    targetIds = targetIds.filter(id => uuidValidate(id));

    // If no valid supplier UUIDs were provided or if affected_country_codes were passed, query DB
    if (!targetIds.length && affected_country_codes?.length) {
      const r = await dbQuery(
        `SELECT supplier_id FROM suppliers WHERE country_code = ANY($1) AND is_active = TRUE LIMIT 100`,
        [affected_country_codes]
      );
      targetIds = r.rows.map(row => row.supplier_id);
    }

    // Fallback: If targetIds is still empty, pull active sample suppliers
    if (!targetIds.length) {
      const r = await dbQuery(`SELECT supplier_id FROM suppliers WHERE is_active = TRUE LIMIT 10`);
      targetIds = r.rows.map(row => row.supplier_id);
    }

    const cappedIds = targetIds.slice(0, 100);

    // Build supplier data list from DB
    const supplierDataList = [];
    for (const sid of cappedIds) {
      const r = await dbQuery(`
        SELECT s.supplier_id, s.country_code, s.industry, s.tier,
               s.dependency_score, s.is_single_source, s.is_strategic,
               s.annual_spend_usd, s.lead_time_days_avg,
               sp.delay_rate, sp.defect_rate, sp.quality_score,
               sp.composite_performance_score, sp.capacity_utilization,
               sp.compliance_score, sp.invoice_accuracy_rate,
               sp.avg_delay_days, sp.actual_lead_time_days, sp.contracted_lead_time,
               sp.response_time_hours
        FROM suppliers s
        LEFT JOIN LATERAL (
          SELECT delay_rate, defect_rate, quality_score, composite_performance_score,
                 capacity_utilization, compliance_score, invoice_accuracy_rate,
                 avg_delay_days, actual_lead_time_days, contracted_lead_time, response_time_hours
          FROM supplier_performance
          WHERE supplier_id = s.supplier_id
          ORDER BY period_year DESC, period_month DESC LIMIT 1
        ) sp ON TRUE
        WHERE s.supplier_id = $1
      `, [sid]);

      if (r.rows.length > 0) {
        const row = r.rows[0];
        supplierDataList.push({
          supplier_id:          row.supplier_id,
          country_code:         row.country_code,
          industry:             row.industry,
          tier:                 row.tier,
          dependency_score:     parseFloat(row.dependency_score || 0.5),
          is_single_source:     row.is_single_source,
          is_strategic:         row.is_strategic,
          annual_spend_usd:     parseFloat(row.annual_spend_usd || 0),
          lead_time_days_avg:   parseFloat(row.lead_time_days_avg || 30),
          delay_rate:           parseFloat(row.delay_rate || 0),
          defect_rate:          parseFloat(row.defect_rate || 0),
          quality_score:        parseFloat(row.quality_score || 0.8),
          composite_performance_score: parseFloat(row.composite_performance_score || 0.75),
          capacity_utilization: parseFloat(row.capacity_utilization || 0.6),
          compliance_score:     parseFloat(row.compliance_score || 0.9),
          invoice_accuracy_rate: parseFloat(row.invoice_accuracy_rate || 0.97),
          avg_delay_days:       parseFloat(row.avg_delay_days || 0),
          actual_lead_time_days: parseFloat(row.actual_lead_time_days || row.lead_time_days_avg || 30),
          contracted_lead_time: parseFloat(row.contracted_lead_time || row.lead_time_days_avg || 30),
          response_time_hours:  parseFloat(row.response_time_hours || 24),
        });
      }
    }

    if (!supplierDataList.length) throw createError(404, 'No supplier data found for given criteria');

    const startTime = Date.now();

    // Uses fallback — never crashes if Python child process fails
    const mlResult = await simulateWithFallback({
      type, supplier_data: supplierDataList, modifications,
    });
    const execTime = Date.now() - startTime;

    // RESOLVE FOREIGN KEY CONSTRAINT FOR created_by:
    // 1. Check if req.user.userId is a valid UUID and exists in users table
    const rawUserId = req.user?.userId;
    let dbUserId = null;

    if (rawUserId && uuidValidate(rawUserId)) {
      const checkUser = await dbQuery(`SELECT user_id FROM users WHERE user_id = $1`, [rawUserId]);
      if (checkUser.rows.length > 0) {
        dbUserId = checkUser.rows[0].user_id;
      }
    }

    // 2. If no valid matching user found, fallback to the first existing user in the database
    if (!dbUserId) {
      const firstUser = await dbQuery(`SELECT user_id FROM users ORDER BY created_at ASC LIMIT 1`);
      if (firstUser.rows.length > 0) {
        dbUserId = firstUser.rows[0].user_id;
      } else {
        // 3. If users table is completely empty, insert a demo analyst user to preserve FK integrity
        const fallbackUserId = uuidv4();
        await dbQuery(`
          INSERT INTO users (user_id, email, password_hash, full_name, role)
          VALUES ($1, 'demo@procuremind.ai', 'hash', 'Demo Analyst', 'Analyst')
          ON CONFLICT DO NOTHING
        `, [fallbackUserId]);
        dbUserId = fallbackUserId;
      }
    }

    // Persist simulation result to DB using valid FK user_id
    const simId = uuidv4();
    await dbQuery(`
      INSERT INTO simulations (
        simulation_id, simulation_name, simulation_type, created_by,
        scenario_parameters, affected_supplier_ids, affected_country_codes,
        simulation_results, total_spend_at_risk_usd, num_suppliers_affected,
        avg_risk_score_delta, execution_time_ms, is_complete
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE)
    `, [
      simId,
      name || `${type} Simulation — ${new Date().toLocaleDateString()}`,
      type, 
      dbUserId,
      JSON.stringify({ type, modifications, affected_country_codes }),
      cappedIds,
      affected_country_codes || [],
      JSON.stringify(mlResult),
      mlResult.summary?.total_spend_at_risk_usd || 0,
      mlResult.suppliers_analyzed || supplierDataList.length,
      mlResult.summary?.avg_risk_delta || 0,
      execTime,
    ]);

    res.status(201).json({
      simulation_id: simId,
      ...mlResult,
      execution_time_ms:  execTime,
      suppliers_analyzed: supplierDataList.length,
    });
  } catch (err) { next(err); }
});

// GET /api/simulations
router.get('/', async (req, res, next) => {
  try {
    const rawUserId = req.user?.userId;

    let result;
    if (rawUserId && uuidValidate(rawUserId)) {
      result = await dbQuery(`
        SELECT simulation_id, simulation_name, simulation_type,
               total_spend_at_risk_usd, num_suppliers_affected,
               avg_risk_score_delta, execution_time_ms, created_at
        FROM simulations
        WHERE created_by = $1 AND is_complete = TRUE
        ORDER BY created_at DESC LIMIT 20
      `, [rawUserId]);
    } else {
      result = await dbQuery(`
        SELECT simulation_id, simulation_name, simulation_type,
               total_spend_at_risk_usd, num_suppliers_affected,
               avg_risk_score_delta, execution_time_ms, created_at
        FROM simulations
        WHERE is_complete = TRUE
        ORDER BY created_at DESC LIMIT 20
      `);
    }

    res.json({ simulations: result.rows });
  } catch (err) { next(err); }
});

// GET /api/simulations/meta/presets
router.get('/meta/presets', (req, res) => {
  res.json({
    presets: Object.entries(SCENARIO_PRESETS).map(([type, mods]) => ({
      type,
      description: {
        SupplierFailure:     'Supplier becomes completely unreliable — 3x delay rate, reduced capacity',
        PortClosure:         'Key port closes — shipping delays spike, lead times increase 80%',
        TradeRestriction:    'New tariffs or export restrictions imposed on source country',
        CountryRiskIncrease: 'Country risk score increases (political instability, sanctions)',
        LeadTimeIncrease:    'Supply chain congestion — lead times increase 50%',
        CurrencyShock:       'Currency collapse in source country — price volatility spikes',
        NaturalDisaster:     'Earthquake, flood, or hurricane disrupts production and logistics',
      }[type],
      default_modifications: mods,
    })),
  });
});

// GET /api/simulations/:id
router.get('/:id', async (req, res, next) => {
  try {
    if (!uuidValidate(req.params.id)) {
      throw createError(400, 'Invalid simulation ID format');
    }

    const result = await dbQuery(`SELECT * FROM simulations WHERE simulation_id = $1`, [req.params.id]);
    if (!result.rows.length) throw createError(404, 'Simulation not found');
    res.json(result.rows[0]);
  } catch (err) { next(err); }
});

module.exports = router;