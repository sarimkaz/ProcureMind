// =============================================================================
// src/server.js — ProcureMind AI Express Server
// =============================================================================

require('dotenv').config();

const express    = require('express');
const cors       = require('cors');
const helmet     = require('helmet');
const morgan     = require('morgan');
const rateLimit  = require('express-rate-limit');

const { testConnection } = require('../config/db');
const { checkMLHealth }  = require('./services/ml.service');
const errorHandler       = require('./middleware/errorHandler');

// Route imports
const authRoutes = require('./routes/auth.routes');
const supplierRoutes = require('./routes/supplier.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const riskRoutes = require('./routes/risk.routes');
const simulationRoutes = require('./routes/simulation.routes');
const copilotRoutes = require('./routes/copilot.routes');
const alertRoutes = require('./routes/alert.routes');
const reportRoutes = require('./routes/report.routes');
const geoRoutes = require('./routes/geo.routes');

const app  = express();
const PORT = process.env.PORT || 5000;

// ADD THIS LINE RIGHT HERE TO FIX THE RATE LIMIT WARNING:
app.set('trust proxy', 1);


// =============================================================================
// MIDDLEWARE STACK
// =============================================================================

// Security headers (XSS, clickjacking, MIME sniffing protection)
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

// CORS — only allow the React frontend origin
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// Request body parsing
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// HTTP request logging (dev: colorized, prod: combined Apache format)
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Global rate limiter — prevents brute force and scraping
const globalLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'), // 15 min
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '200'),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
});
app.use('/api/', globalLimiter);

// Stricter limiter for auth routes
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many auth attempts. Please wait 15 minutes.' },
});

// =============================================================================
// HEALTH CHECK (no auth required — used by ML service startup check)
// =============================================================================

app.get('/health', async (req, res) => {
  res.json({
    status: 'ok',
    service: 'ProcureMind AI Backend',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV,
  });
});

// =============================================================================
// API ROUTES
// =============================================================================

app.use('/api/auth',        authLimiter, authRoutes);
app.use('/api/suppliers',   supplierRoutes);
app.use('/api/dashboard',   dashboardRoutes);
app.use('/api/risk',        riskRoutes);
app.use('/api/simulations', simulationRoutes);
app.use('/api/copilot',     copilotRoutes);
app.use('/api/alerts',      alertRoutes);
app.use('/api/reports',     reportRoutes);
app.use('/api/geo',         geoRoutes);

// =============================================================================
// 404 HANDLER
// =============================================================================

app.use((req, res) => {
  res.status(404).json({
    error: 'Route not found',
    path: req.originalUrl,
    method: req.method,
  });
});

// =============================================================================
// CENTRALIZED ERROR HANDLER (must be last)
// =============================================================================

app.use(errorHandler);

// =============================================================================
// STARTUP
// =============================================================================

const start = async () => {
  console.log('\n========================================');
  console.log('  ProcureMind AI — Backend Server');
  console.log('========================================');

  // 1. Verify DB connection
  const dbOk = await testConnection();
  if (!dbOk) {
    console.error('[STARTUP] Database connection failed. Exiting.');
    process.exit(1);
  }

  // 2. Verify ML models loaded (non-blocking — app still starts if ML is slow)
  checkMLHealth()
    .then((result) => {
      if (result.status === 'OK') {
        console.log('[ML] All models loaded and ready.');
      } else {
        console.warn('[ML] WARNING — some models may be missing:', result.files);
      }
    })
    .catch((err) => {
      console.warn('[ML] Health check failed (non-fatal):', err.message);
    });

  // 3. Start listening
  app.listen(PORT, () => {
    console.log(`\n[SERVER] Running on http://localhost:${PORT}`);
    console.log(`[ENV]    NODE_ENV = ${process.env.NODE_ENV}`);
    console.log(`[DB]     ${process.env.DB_NAME}@${process.env.DB_HOST}:${process.env.DB_PORT}`);
    console.log('========================================\n');
  });
};

start();

module.exports = app;
