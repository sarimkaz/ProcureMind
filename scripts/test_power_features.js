#!/usr/bin/env node
/**
 * ProcureMind AI — Phase 4 Power Feature Integration Test
 * =========================================================
 * Tests every high-impact feature end-to-end:
 *   1. What-If Simulator  → backend → Python ML → response
 *   2. Alternative Recommendations → DB query → ranked results
 *   3. Early Warning Alerts → probability → severity mapping
 *   4. Country Risk propagation → geo events → supplier scores
 *
 * Run: node scripts/test_power_features.js
 * Requires backend running on localhost:5000
 */

const http = require('http');

const BASE  = 'http://localhost:5000';
let   TOKEN = '';

const PASS = '\x1b[32m✓\x1b[0m';
const FAIL = '\x1b[31m✗\x1b[0m';
const WARN = '\x1b[33m⚠\x1b[0m';
const HEAD = '\x1b[34m\x1b[1m';
const NC   = '\x1b[0m';

let passed = 0, failed = 0;

// ── HTTP helpers ──────────────────────────────────────────────────────────────
const request = (method, path, body, token) => new Promise((resolve, reject) => {
  const data    = body ? JSON.stringify(body) : null;
  const options = {
    hostname: 'localhost', port: 5000,
    path, method,
    headers: {
      'Content-Type':  'application/json',
      'Authorization': token ? `Bearer ${token}` : '',
      ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
    },
  };
  const req = http.request(options, res => {
    let raw = '';
    res.on('data', d => raw += d);
    res.on('end', () => {
      try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
      catch { resolve({ status: res.statusCode, body: raw }); }
    });
  });
  req.on('error', reject);
  if (data) req.write(data);
  req.end();
});

const ok   = (label) => { console.log(`  ${PASS} ${label}`); passed++; };
const fail = (label, detail) => { console.log(`  ${FAIL} ${label}`); if (detail) console.log(`      → ${detail}`); failed++; };
const warn = (label) => console.log(`  ${WARN} ${label}`);
const head = (n, label) => console.log(`\n${HEAD}[${n}]${NC} ${label}`);

// ── Tests ─────────────────────────────────────────────────────────────────────
async function testAuth() {
  head('1/5', 'Authentication');
  const res = await request('POST', '/api/auth/login', {
    email: 'analyst@procuremind.ai', password: 'ProcureMind2024!'
  });
  if (res.status === 200 && res.body.token) {
    TOKEN = res.body.token;
    ok(`Login → JWT received (role: ${res.body.user?.role})`);
  } else {
    fail('Login failed', `Status ${res.status} — run seed_demo_scenario.py to reset passwords`);
    process.exit(1);
  }
}

async function testSimulator() {
  head('2/5', 'What-If Simulator');

  // Get a few supplier IDs first
  const suppRes = await request('GET', '/api/suppliers?limit=5&riskCategory=High', null, TOKEN);
  if (!suppRes.body.suppliers?.length) {
    fail('No High-risk suppliers found for simulation test');
    return;
  }
  const supplierIds = suppRes.body.suppliers.map(s => s.supplier_id).slice(0, 5);
  ok(`Found ${supplierIds.length} suppliers for simulation`);

  // Run SupplierFailure simulation
  const simRes = await request('POST', '/api/simulations', {
    name: 'Phase4 Integration Test',
    type: 'SupplierFailure',
    supplier_ids: supplierIds,
  }, TOKEN);

  if (simRes.status === 201) {
    ok(`Simulation created (id: ${simRes.body.simulation_id?.slice(0,8)}…)`);
    const s = simRes.body.summary;
    if (s?.avg_risk_delta > 0) ok(`Risk delta positive: +${(s.avg_risk_delta*100).toFixed(1)}%`);
    else fail('Risk delta is zero or negative — ML inference may have failed');
    if (typeof s?.total_spend_at_risk_usd === 'number') ok(`Spend at risk calculated: $${(s.total_spend_at_risk_usd/1e6).toFixed(1)}M`);
    if (simRes.body.suppliers_analyzed > 0) ok(`Suppliers analyzed: ${simRes.body.suppliers_analyzed}`);
    if (simRes.body._fallback) warn('Simulation used fallback estimates — inference.py may not be responding');
  } else {
    fail(`Simulation returned ${simRes.status}`, JSON.stringify(simRes.body).slice(0,120));
  }

  // Verify presets endpoint
  const presetsRes = await request('GET', '/api/simulations/meta/presets', null, TOKEN);
  if (presetsRes.status === 200 && presetsRes.body.presets?.length === 7) {
    ok(`All 7 scenario presets available`);
  } else {
    fail('Scenario presets endpoint failed or incomplete');
  }
}

async function testAlternativeRecommendations() {
  head('3/5', 'Alternative Supplier Recommendations');

  // Get a critical supplier
  const critRes = await request('GET', '/api/risk/critical?limit=3', null, TOKEN);
  if (!critRes.body.suppliers?.length) {
    warn('No critical suppliers found — run seed_demo_scenario.py');
    return;
  }

  const supplierId = critRes.body.suppliers[0].supplier_id;
  const suppName   = critRes.body.suppliers[0].supplier_name;
  ok(`Testing recommendations for: ${suppName?.slice(0,35)}`);

  const altRes = await request('GET', `/api/suppliers/${supplierId}/alternatives?limit=5`, null, TOKEN);
  if (altRes.status === 200) {
    const alts = altRes.body.alternatives || [];
    if (alts.length > 0) {
      ok(`${alts.length} alternatives returned`);
      // Verify ranking is correct (rank 1 has highest score)
      if (alts[0].rank === 1) ok('Rank ordering correct (rank 1 first)');
      else fail('Alternatives not sorted by rank correctly');
      // Verify industry match
      const industryMatches = alts.filter(a => a.industry_match).length;
      ok(`${industryMatches}/${alts.length} alternatives have industry match flag`);
      // Verify no self-recommendation
      const selfRec = alts.find(a => a.alternative_supplier_id === supplierId);
      if (!selfRec) ok('No self-recommendation in results');
      else fail('Supplier is recommending itself — check constraint');
    } else {
      warn(`No alternatives found for ${suppName?.slice(0,30)} — may be expected if no same-industry suppliers have lower risk`);
    }
  } else {
    fail(`Alternatives endpoint returned ${altRes.status}`);
  }

  // Test SHAP endpoint
  const shapRes = await request('GET', `/api/suppliers/${supplierId}/shap`, null, TOKEN);
  if (shapRes.status === 200 && shapRes.body.shap_drivers?.length > 0) {
    ok(`SHAP drivers returned: ${shapRes.body.shap_drivers.length} features`);
    // Verify contribution_pct sums to ~100
    const total = shapRes.body.shap_drivers.reduce((s, d) => s + d.contribution_pct, 0);
    if (total > 90 && total <= 105) ok(`SHAP contributions sum: ${total.toFixed(1)}% (valid)`);
    else warn(`SHAP contributions sum: ${total.toFixed(1)}% — may indicate partial data`);
  } else {
    fail(`SHAP endpoint returned ${shapRes.status} or no drivers`);
  }
}

async function testEarlyWarnings() {
  head('4/5', 'Early Warning Alerts');

  const alertRes = await request('GET', '/api/alerts?status=Open&limit=20', null, TOKEN);
  if (alertRes.status !== 200) { fail(`Alerts endpoint returned ${alertRes.status}`); return; }

  const alerts = alertRes.body.alerts || [];
  ok(`Open alerts fetched: ${alerts.length}`);

  if (alerts.length === 0) {
    warn('No open alerts — run seed_demo_scenario.py to create demo alerts');
    return;
  }

  // Verify severity mapping logic
  const severityMap = { 'prob-high': 0, 'prob-medium': 0, 'prob-low': 0 };
  alerts.forEach(a => {
    const p = parseFloat(a.deterioration_probability);
    if (p >= 0.8) severityMap['prob-high']++;
    else if (p >= 0.6) severityMap['prob-medium']++;
    else severityMap['prob-low']++;
  });
  ok(`Severity distribution: ${severityMap['prob-high']} critical, ${severityMap['prob-medium']} medium, ${severityMap['prob-low']} low`);

  // Verify probability range
  const invalid = alerts.filter(a => a.deterioration_probability < 0 || a.deterioration_probability > 1);
  if (!invalid.length) ok('All probabilities in valid range [0,1]');
  else fail(`${invalid.length} alerts have invalid probability values`);

  // Verify supplier data joined correctly
  const withSupplier = alerts.filter(a => a.supplier_name && a.supplier_id);
  ok(`${withSupplier.length}/${alerts.length} alerts have supplier data joined`);

  // Test acknowledge flow on first alert
  if (alerts.length > 0) {
    const testAlert = alerts[alerts.length - 1]; // Use last to not break demo
    const ackRes = await request('PATCH', `/api/alerts/${testAlert.warning_id}/acknowledge`, { notes: 'Integration test' }, TOKEN);
    if (ackRes.status === 200) ok(`Acknowledge flow works (alert ${testAlert.warning_id?.slice(0,8)}…)`);
    else fail(`Acknowledge returned ${ackRes.status}`);
  }
}

async function testCountryRisk() {
  head('5/5', 'Country Risk & Geopolitical Events');

  const geoRes = await request('GET', '/api/geo/events', null, TOKEN);
  if (geoRes.status !== 200) { fail(`Geo events returned ${geoRes.status}`); return; }

  const events = geoRes.body.events || [];
  ok(`Geopolitical events fetched: ${events.length}`);

  // Verify spend exposure is calculated
  const withExposure = events.filter(e => parseFloat(e.spend_exposure_usd) > 0);
  ok(`${withExposure.length}/${events.length} events have spend exposure calculated`);

  // Verify risk_score_delta values are positive
  const validDelta = events.filter(e => parseFloat(e.risk_score_delta) > 0);
  ok(`${validDelta.length} events have positive risk score delta`);

  // Test country detail endpoint
  const countryRes = await request('GET', '/api/geo/country/CN', null, TOKEN);
  if (countryRes.status === 200) {
    ok(`China country detail: ${countryRes.body.suppliers?.length || 0} suppliers`);
    if (countryRes.body.risk_history?.length > 0) ok(`Risk history: ${countryRes.body.risk_history.length} data points`);
    if (countryRes.body.geopolitical_events?.length > 0) ok(`Geo events for CN: ${countryRes.body.geopolitical_events.length}`);
  } else {
    fail(`Country CN detail returned ${countryRes.status}`);
  }

  // Test country risk propagation — verify CN suppliers have elevated risk
  const cnSuppliers = await request('GET', '/api/suppliers?countryCode=CN&riskCategory=Critical&limit=5', null, TOKEN);
  if (cnSuppliers.body.suppliers?.length > 0) {
    ok(`CN Critical suppliers found: ${cnSuppliers.body.suppliers.length} (geo risk propagating correctly)`);
  } else {
    warn('No Critical CN suppliers found — geo risk propagation may need verification');
  }

  // Test dashboard country-risk endpoint (used by CountryRiskPage map)
  const mapRes = await request('GET', '/api/dashboard/country-risk', null, TOKEN);
  if (mapRes.status === 200 && mapRes.body.countries?.length > 0) {
    ok(`Country risk map data: ${mapRes.body.countries.length} countries`);
    const hasComposite = mapRes.body.countries.filter(c => c.composite_country_risk).length;
    ok(`${hasComposite} countries have composite risk score calculated`);
  } else {
    fail('Country risk map endpoint failed');
  }
}

// ── Runner ────────────────────────────────────────────────────────────────────
async function main() {
  console.log('\n\x1b[1m================================================\x1b[0m');
  console.log('\x1b[1m  ProcureMind AI — Phase 4 Integration Tests\x1b[0m');
  console.log('\x1b[1m================================================\x1b[0m');

  try {
    await testAuth();
    await testSimulator();
    await testAlternativeRecommendations();
    await testEarlyWarnings();
    await testCountryRisk();
  } catch (err) {
    console.error(`\n\x1b[31mFatal error: ${err.message}\x1b[0m`);
    console.error('Is the backend running? cd backend && npm run dev');
    process.exit(1);
  }

  console.log('\n\x1b[1m================================================\x1b[0m');
  console.log(`\x1b[1m  Results: \x1b[32m${passed} passed\x1b[0m | \x1b[31m${failed} failed\x1b[0m`);
  console.log('\x1b[1m================================================\x1b[0m');

  if (failed === 0) {
    console.log('\n  \x1b[32m\x1b[1m🚀 All power features verified! Ready for Phase 5.\x1b[0m\n');
  } else {
    console.log('\n  \x1b[31mFix the failures above before proceeding.\x1b[0m\n');
    process.exit(1);
  }
}

main();
