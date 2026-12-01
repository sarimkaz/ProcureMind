// =============================================================================
// middleware/errorHandler.js — Centralized Error Handler
// All thrown errors bubble up here. No try/catch duplication in routes.
// =============================================================================

const errorHandler = (err, req, res, next) => {
  // Log full error in dev, minimal in prod
  if (process.env.NODE_ENV !== 'production') {
    console.error(`[ERROR] ${req.method} ${req.originalUrl}`);
    console.error(err.stack || err.message);
  } else {
    console.error(`[ERROR] ${req.method} ${req.originalUrl} — ${err.message}`);
  }

  // Known operational errors (thrown intentionally with a status)
  if (err.status) {
    return res.status(err.status).json({
      error: err.message,
      ...(process.env.NODE_ENV !== 'production' && { stack: err.stack }),
    });
  }

  // PostgreSQL errors
  if (err.code) {
    switch (err.code) {
      case '23505': // unique_violation
        return res.status(409).json({ error: 'Duplicate entry — resource already exists.' });
      case '23503': // foreign_key_violation
        return res.status(400).json({ error: 'Referenced resource does not exist.' });
      case '22P02': // invalid_text_representation (bad UUID etc)
        return res.status(400).json({ error: 'Invalid ID format.' });
      case '42P01': // undefined_table
        return res.status(500).json({ error: 'Database schema error. Run schema migrations.' });
      default:
        return res.status(500).json({ error: `Database error: ${err.message}` });
    }
  }

  // Default 500
  res.status(500).json({
    error: 'Internal server error.',
    ...(process.env.NODE_ENV !== 'production' && { detail: err.message }),
  });
};

/**
 * Helper to create a structured API error with a status code.
 * Usage: throw createError(404, 'Supplier not found')
 */
const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

module.exports = errorHandler;
module.exports.createError = createError;