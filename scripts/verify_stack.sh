#!/bin/bash
# =============================================================================
# ProcureMind AI — Pre-Demo Stack Verification
# Run this 30 minutes before your presentation.
# Checks every dependency and gives a clear fix for each failure.
# =============================================================================

# ── Colors ────────────────────────────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
BLUE='\033[0;34m'; BOLD='\033[1m'; NC='\033[0m'

PASS=0; FAIL=0; WARN=0

ok()   { echo -e "  ${GREEN}✓${NC} $1"; ((PASS++)); }
fail() { echo -e "  ${RED}✗${NC} $1"; echo -e "    ${YELLOW}Fix: $2${NC}"; ((FAIL++)); }
warn() { echo -e "  ${YELLOW}⚠${NC} $1"; ((WARN++)); }
head() { echo -e "\n${BOLD}${BLUE}[$1]${NC} $2"; }

echo ""
echo -e "${BOLD}================================================${NC}"
echo -e "${BOLD}  ProcureMind AI — Pre-Demo Health Check${NC}"
echo -e "${BOLD}================================================${NC}"

# Load .env from backend directory
ENV_FILE="./backend/.env"
if [ -f "$ENV_FILE" ]; then
  export $(grep -v '^#' "$ENV_FILE" | grep -v '^$' | xargs) 2>/dev/null
  ok "Loaded .env from $ENV_FILE"
else
  fail ".env not found at $ENV_FILE" "cp backend/.env.example backend/.env  then fill in your values"
fi

DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-procuremind}"
DB_USER="${DB_USER:-postgres}"
DB_PASSWORD="${DB_PASSWORD:-}"
PYTHON_CMD="${PYTHON_CMD:-python}"
ML_MODELS_DIR="${ML_MODELS_DIR:-./backend/ml_models}"

# ─────────────────────────────────────────────────────────────────────────────
head "1/7" "Node.js & npm"
# ─────────────────────────────────────────────────────────────────────────────
if command -v node &>/dev/null; then
  NODE_VER=$(node --version)
  ok "Node.js $NODE_VER"
else
  fail "Node.js not found" "Install from https://nodejs.org (v18+)"
fi

if command -v npm &>/dev/null; then
  ok "npm $(npm --version)"
else
  fail "npm not found" "Install Node.js from https://nodejs.org"
fi

if [ -d "./backend/node_modules" ]; then
  ok "backend/node_modules exists"
else
  warn "backend/node_modules missing — running npm install…"
  cd backend && npm install --silent && cd ..
  ok "backend npm install complete"
fi

if [ -d "./frontend/node_modules" ]; then
  ok "frontend/node_modules exists"
else
  warn "frontend/node_modules missing — running npm install…"
  cd frontend && npm install --silent && cd ..
  ok "frontend npm install complete"
fi

# ─────────────────────────────────────────────────────────────────────────────
head "2/7" "Python & ML Dependencies"
# ─────────────────────────────────────────────────────────────────────────────
if command -v $PYTHON_CMD &>/dev/null; then
  PY_VER=$($PYTHON_CMD --version 2>&1)
  ok "$PY_VER (command: $PYTHON_CMD)"
else
  fail "Python not found at '$PYTHON_CMD'" "Set PYTHON_CMD=python3 in backend/.env  or install Python 3.9+"
fi

for pkg in numpy pandas scikit-learn xgboost shap joblib; do
  if $PYTHON_CMD -c "import $pkg" 2>/dev/null; then
    ok "Python package: $pkg"
  else
    fail "Python package missing: $pkg" "pip install $pkg"
  fi
done

# ─────────────────────────────────────────────────────────────────────────────
head "3/7" "ML Model Files"
# ─────────────────────────────────────────────────────────────────────────────
REQUIRED_MODELS=(
  "inference.py"
  "risk_model.pkl"
  "risk_model_calibrated.pkl"
  "scaler.pkl"
  "early_warning_model.pkl"
  "ew_scaler.pkl"
  "isolation_forest.pkl"
  "iso_scaler.pkl"
  "segmentation_model.pkl"
  "seg_scaler.pkl"
  "feature_columns.json"
  "ew_feature_columns.json"
  "shap_global_importance.json"
  "cluster_labels.json"
)

MODELS_OK=true
for f in "${REQUIRED_MODELS[@]}"; do
  if [ -f "$ML_MODELS_DIR/$f" ]; then
    ok "$f"
  else
    fail "$f missing from $ML_MODELS_DIR/" "Download from Google Colab ml_outputs/ and place in backend/ml_models/"
    MODELS_OK=false
  fi
done

if [ "$MODELS_OK" = true ]; then
  echo -e "\n  Running inference health check…"
  HEALTH=$($PYTHON_CMD "$ML_MODELS_DIR/inference.py" --mode health_check 2>&1)
  if echo "$HEALTH" | grep -q '"status": "OK"'; then
    ok "inference.py health check → OK"
  else
    fail "inference.py health check failed" "Check Python packages and model files. Run: python backend/ml_models/inference.py --mode health_check"
    echo "    Output: ${HEALTH:0:200}"
  fi
fi

# ─────────────────────────────────────────────────────────────────────────────
head "4/7" "PostgreSQL Database"
# ─────────────────────────────────────────────────────────────────────────────
if command -v psql &>/dev/null; then
  ok "psql client available"
  # Test connection
  if PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -c "SELECT 1" &>/dev/null; then
    ok "Database connection → $DB_NAME@$DB_HOST:$DB_PORT"

    # Check row counts
    SUPPLIER_COUNT=$(PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -t -c "SELECT COUNT(*) FROM suppliers" 2>/dev/null | tr -d ' ')
    SCORE_COUNT=$(PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -t -c "SELECT COUNT(*) FROM supplier_risk_scores" 2>/dev/null | tr -d ' ')
    ALERT_COUNT=$(PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -t -c "SELECT COUNT(*) FROM early_warning_signals WHERE alert_status='Open'" 2>/dev/null | tr -d ' ')

    if [ "${SUPPLIER_COUNT:-0}" -gt 1000 ]; then
      ok "suppliers table: $SUPPLIER_COUNT rows"
    else
      fail "suppliers table has only $SUPPLIER_COUNT rows" "Run Phase 0 data import: python ml/data_generation/generate_data.py --db-push"
    fi

    if [ "${SCORE_COUNT:-0}" -gt 100 ]; then
      ok "supplier_risk_scores: $SCORE_COUNT rows"
    else
      fail "supplier_risk_scores empty ($SCORE_COUNT rows)" "Run Phase 1 ML pipeline then import: psql -f database/seeds/003_import_ml_outputs.sql"
    fi

    if [ "${ALERT_COUNT:-0}" -gt 0 ]; then
      ok "early_warning_signals (Open): $ALERT_COUNT alerts"
    else
      warn "No open early warning alerts — run: python scripts/seed_demo_scenario.py"
    fi

  else
    fail "Cannot connect to PostgreSQL" "Check DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD in backend/.env\nMake sure PostgreSQL is running (pgAdmin → Start Server)"
  fi
else
  warn "psql not in PATH — skipping DB row count checks (pgAdmin is fine for the demo)"
fi

# ─────────────────────────────────────────────────────────────────────────────
head "5/7" "Backend API"
# ─────────────────────────────────────────────────────────────────────────────
# Try to hit the health endpoint (backend must already be running for this)
if command -v curl &>/dev/null; then
  BACKEND_PORT="${PORT:-5000}"
  HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost:$BACKEND_PORT/health" 2>/dev/null)
  if [ "$HTTP_STATUS" = "200" ]; then
    ok "Backend API running on port $BACKEND_PORT"
    # Test a protected endpoint to verify DB+JWT chain
    LOGIN_RESP=$(curl -s -X POST "http://localhost:$BACKEND_PORT/api/auth/login" \
      -H "Content-Type: application/json" \
      -d '{"email":"analyst@procuremind.ai","password":"ProcureMind2024!"}' 2>/dev/null)
    if echo "$LOGIN_RESP" | grep -q '"token"'; then
      ok "Login endpoint → JWT returned ✓"
      TOKEN=$(echo "$LOGIN_RESP" | grep -o '"token":"[^"]*"' | cut -d'"' -f4)
      DASH_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost:$BACKEND_PORT/api/dashboard/summary" -H "Authorization: Bearer $TOKEN" 2>/dev/null)
      if [ "$DASH_STATUS" = "200" ]; then
        ok "Dashboard summary endpoint → 200 ✓"
      else
        fail "Dashboard endpoint returned $DASH_STATUS" "Check backend console for errors"
      fi
    else
      fail "Login failed — check password hash" "Run: python scripts/seed_demo_scenario.py to reset passwords"
    fi
  else
    warn "Backend not running yet (HTTP $HTTP_STATUS) — start with: npm run dev in backend/"
  fi
else
  warn "curl not available — start backend manually: cd backend && npm run dev"
fi

# ─────────────────────────────────────────────────────────────────────────────
head "6/7" "Frontend"
# ─────────────────────────────────────────────────────────────────────────────
if [ -f "./frontend/src/App.js" ]; then
  ok "frontend/src/App.js exists"
else
  fail "Frontend source missing" "Unzip procuremind_phase3_frontend.zip into frontend/"
fi

if [ -f "./frontend/package.json" ]; then
  ok "frontend/package.json exists"
else
  fail "frontend/package.json missing" "Restore from Phase 3 deliverable"
fi

FRONTEND_PORT=3000
if command -v curl &>/dev/null; then
  FE_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost:$FRONTEND_PORT" 2>/dev/null)
  if [ "$FE_STATUS" = "200" ]; then
    ok "Frontend running on port $FRONTEND_PORT"
  else
    warn "Frontend not running yet — start with: npm start in frontend/"
  fi
fi

# ─────────────────────────────────────────────────────────────────────────────
head "7/7" "OpenAI API Key"
# ─────────────────────────────────────────────────────────────────────────────
if [ -z "$OPENAI_API_KEY" ] || [ "$OPENAI_API_KEY" = "sk-your-openai-key-here" ]; then
  warn "OPENAI_API_KEY not set — Copilot and Report Generator will not work"
  echo -e "    ${YELLOW}Fix: Get a key from platform.openai.com and set in backend/.env${NC}"
else
  # Quick format check
  if echo "$OPENAI_API_KEY" | grep -qE "^sk-"; then
    ok "OPENAI_API_KEY looks valid (sk-…)"
  else
    warn "OPENAI_API_KEY format unusual — verify it's correct"
  fi
fi

# ─────────────────────────────────────────────────────────────────────────────
# SUMMARY
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}================================================${NC}"
echo -e "${BOLD}  Results: ${GREEN}$PASS passed${NC} | ${RED}$FAIL failed${NC} | ${YELLOW}$WARN warnings${NC}"
echo -e "${BOLD}================================================${NC}"

if [ $FAIL -eq 0 ]; then
  echo -e "\n  ${GREEN}${BOLD}🚀 Stack is demo-ready!${NC}"
  echo -e "  Backend:  http://localhost:${PORT:-5000}"
  echo -e "  Frontend: http://localhost:3000"
  echo -e "  Login:    analyst@procuremind.ai / ProcureMind2024!\n"
else
  echo -e "\n  ${RED}${BOLD}Fix the $FAIL failure(s) above before your demo.${NC}\n"
  exit 1
fi
