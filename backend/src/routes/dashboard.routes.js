// =============================================================================
// routes/dashboard.routes.js
// =============================================================================

const express = require('express');
const { authenticate } = require('../middleware/auth');
const {
  getExecutiveSummary,
  getCountryRiskData,
  getPortfolioRiskTrend,
  getClusterDistribution,
} = require('../services/dashboard.service');

const router = express.Router();
router.use(authenticate);

// GET /api/dashboard/summary
// Main KPI cards + spend at risk + top worsening suppliers
router.get('/summary', async (req, res, next) => {
  try {
    const data = await getExecutiveSummary();
    res.json(data);
  } catch (err) { next(err); }
});

// GET /api/dashboard/country-risk
// World map choropleth data
router.get('/country-risk', async (req, res, next) => {
  try {
    const data = await getCountryRiskData();
    res.json(data);
  } catch (err) { next(err); }
});

// GET /api/dashboard/trend
// Portfolio-level monthly risk trend for main chart
router.get('/trend', async (req, res, next) => {
  try {
    const data = await getPortfolioRiskTrend();
    res.json(data);
  } catch (err) { next(err); }
});

// GET /api/dashboard/clusters
// Supplier segmentation cluster distribution
router.get('/clusters', async (req, res, next) => {
  try {
    const data = await getClusterDistribution();
    res.json(data);
  } catch (err) { next(err); }
});

// GET /api/dashboard/shap-global
// Global SHAP feature importance for explainability panel
router.get('/shap-global', async (req, res, next) => {
  try {
    const fs   = require('fs');
    const path = require('path');
    const filePath = path.join(
      process.env.ML_MODELS_DIR || './ml_models',
      'shap_global_importance.json'
    );
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'SHAP global importance file not found' });
    }
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    // Sort descending and return top 20
    const sorted = Object.entries(data)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 20)
      .map(([feature, importance]) => ({
        feature,
        importance: parseFloat(importance.toFixed(6)),
        feature_label: feature.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
      }));
    res.json({ features: sorted });
  } catch (err) { next(err); }
});

module.exports = router;


// =============================================================================
// routes/risk.routes.js
// =============================================================================

module.exports = router;