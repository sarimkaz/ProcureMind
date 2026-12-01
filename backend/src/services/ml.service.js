// =============================================================================
// services/ml.service.js — ML Inference Bridge
// All calls to inference.py go through this module.
// Uses child_process.spawn() — stdout is the JSON result.
// =============================================================================

const { spawn } = require('child_process');
const path = require('path');

const MODELS_DIR  = path.resolve(process.env.ML_MODELS_DIR || './ml_models');
const PYTHON_CMD  = process.env.PYTHON_CMD || 'python';
const SCRIPT_PATH = path.join(MODELS_DIR, 'inference.py');
const TIMEOUT_MS  = 30000; // 30 second max per inference call

/**
 * Internal: spawn inference.py with given args and return parsed JSON result.
 * @param {string[]} args - CLI arguments to pass to inference.py
 * @returns {Promise<object>}
 */
const runInference = (args) => {
  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';

    const child = spawn(PYTHON_CMD, [SCRIPT_PATH, ...args], {
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
    });

    child.stdout.on('data', (data) => { stdout += data.toString(); });
    child.stderr.on('data', (data) => { stderr += data.toString(); });

    // Timeout guard — kill process if it hangs
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`ML inference timed out after ${TIMEOUT_MS}ms`));
    }, TIMEOUT_MS);

    child.on('close', (code) => {
      clearTimeout(timer);

      if (code !== 0) {
        // Try to parse the error JSON from stderr
        try {
          const errorObj = JSON.parse(stderr);
          reject(new Error(errorObj.message || `inference.py exited with code ${code}`));
        } catch {
          reject(new Error(`inference.py failed (exit ${code}): ${stderr.slice(0, 500)}`));
        }
        return;
      }

      try {
        const result = JSON.parse(stdout.trim());
        // Check if inference.py itself returned an error object
        if (result.error === true) {
          reject(new Error(result.message || 'ML inference returned an error'));
          return;
        }
        resolve(result);
      } catch (parseErr) {
        reject(new Error(`Failed to parse inference.py output: ${stdout.slice(0, 300)}`));
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      if (err.code === 'ENOENT') {
        reject(new Error(`Python not found at "${PYTHON_CMD}". Set PYTHON_CMD in .env`));
      } else {
        reject(err);
      }
    });
  });
};

// =============================================================================
// PUBLIC API
// =============================================================================

/**
 * Score a single supplier on demand.
 * @param {object} supplierData - Supplier + performance feature object
 * @returns {Promise<{risk_score, risk_category, failure_probability_30d, top_shap_drivers, explanation_text, ...}>}
 */
const scoreSupplier = async (supplierData) => {
  return runInference([
    '--mode', 'score_supplier',
    '--data_json', JSON.stringify(supplierData),
  ]);
};

/**
 * Run early warning detection for a single supplier.
 * @param {object} supplierData - Supplier + rolling trend features
 * @returns {Promise<{deterioration_probability, anomaly_score, is_alert, signal_type, ...}>}
 */
const checkEarlyWarning = async (supplierData) => {
  return runInference([
    '--mode', 'early_warning',
    '--data_json', JSON.stringify(supplierData),
  ]);
};

/**
 * Run a what-if simulation scenario.
 * @param {object} scenario - { type, supplier_data: [...], modifications: {...} }
 * @returns {Promise<{summary, supplier_results, ...}>}
 */
const runSimulation = async (scenario) => {
  return runInference([
    '--mode', 'simulate',
    '--scenario_json', JSON.stringify(scenario),
  ]);
};

/**
 * Check that all ML models are loaded and inference.py is callable.
 * Called on server startup.
 * @returns {Promise<{status: 'OK'|'DEGRADED', files: object}>}
 */
const checkMLHealth = async () => {
  return runInference(['--mode', 'health_check']);
};

module.exports = { scoreSupplier, checkEarlyWarning, runSimulation, checkMLHealth };
