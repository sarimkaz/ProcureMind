// =============================================================================
// routes/supplier.routes.js
// =============================================================================

const express = require('express');
const { authenticate } = require('../middleware/auth');
const {
  getSuppliers,
  getSupplierById,
  getSupplierHistory,
  getSupplierRiskHistory,
  getSupplierRiskEvents,
  getSupplierDependencies,
  getAlternativeRecommendations,
  getSupplierSHAP,
} = require('../services/supplier.service');

const router = express.Router();

// All supplier routes require authentication
router.use(authenticate);

// GET /api/suppliers
// Query params: page, limit, sortBy, sortOrder, riskCategory, industry,
//               countryCode, tier, search, isStrategic, isSingleSource
router.get('/', async (req, res, next) => {
  try {
    const result = await getSuppliers({
      page:           parseInt(req.query.page)  || 1,
      limit:          parseInt(req.query.limit) || 50,
      sortBy:         req.query.sortBy          || 'risk_score',
      sortOrder:      req.query.sortOrder        || 'desc',
      riskCategory:   req.query.riskCategory,
      industry:       req.query.industry,
      countryCode:    req.query.countryCode,
      tier:           req.query.tier,
      search:         req.query.search,
      isStrategic:    req.query.isStrategic,
      isSingleSource: req.query.isSingleSource,
    });
    res.json(result);
  } catch (err) { next(err); }
});

// GET /api/suppliers/:id
router.get('/:id', async (req, res, next) => {
  try {
    const supplier = await getSupplierById(req.params.id);
    res.json(supplier);
  } catch (err) { next(err); }
});

// GET /api/suppliers/:id/history
// Returns 48-month performance time series
router.get('/:id/history', async (req, res, next) => {
  try {
    const months = parseInt(req.query.months) || 48;
    const history = await getSupplierHistory(req.params.id, months);
    res.json({ supplier_id: req.params.id, history });
  } catch (err) { next(err); }
});

// GET /api/suppliers/:id/risk-history
// Returns scoring history (when rescored monthly)
router.get('/:id/risk-history', async (req, res, next) => {
  try {
    const history = await getSupplierRiskHistory(req.params.id);
    res.json({ supplier_id: req.params.id, risk_history: history });
  } catch (err) { next(err); }
});

// GET /api/suppliers/:id/events
router.get('/:id/events', async (req, res, next) => {
  try {
    const limit = parseInt(req.query.limit) || 20;
    const events = await getSupplierRiskEvents(req.params.id, limit);
    res.json({ supplier_id: req.params.id, events });
  } catch (err) { next(err); }
});

// GET /api/suppliers/:id/dependencies
// Returns upstream + downstream graph edges for React Flow
router.get('/:id/dependencies', async (req, res, next) => {
  try {
    const deps = await getSupplierDependencies(req.params.id);
    res.json({ supplier_id: req.params.id, ...deps });
  } catch (err) { next(err); }
});

// GET /api/suppliers/:id/alternatives
// Returns top-N recommended alternative suppliers
router.get('/:id/alternatives', async (req, res, next) => {
  try {
    const limit = parseInt(req.query.limit) || 5;
    const alternatives = await getAlternativeRecommendations(req.params.id, limit);
    res.json({ supplier_id: req.params.id, alternatives });
  } catch (err) { next(err); }
});

// GET /api/suppliers/:id/shap
// Returns SHAP explanation for the Explainability Panel
router.get('/:id/shap', async (req, res, next) => {
  try {
    const shap = await getSupplierSHAP(req.params.id);
    res.json(shap);
  } catch (err) { next(err); }
});

module.exports = router;
