// =============================================================================
// config/db.js — PostgreSQL Connection Pool
// All database access goes through this module.
// Uses pg.Pool for connection reuse — never open a new connection per request.
// =============================================================================

const { Pool } = require('pg');

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME     || 'procuremind',
  user:     process.env.DB_USER     || 'postgres',
  password: process.env.DB_PASSWORD || '',
  min:      parseInt(process.env.DB_POOL_MIN || '2'),
  max:      parseInt(process.env.DB_POOL_MAX || '10'),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

// Log pool errors — prevents silent connection failures
pool.on('error', (err) => {
  console.error('[DB] Unexpected pool error:', err.message);
});

/**
 * Execute a parameterized SQL query.
 * @param {string} text   - SQL string with $1, $2 placeholders
 * @param {Array}  params - Parameter values
 * @returns {Promise<pg.QueryResult>}
 */
const query = (text, params) => pool.query(text, params);

/**
 * Get a client from the pool for multi-statement transactions.
 * Remember to call client.release() in finally block.
 */
const getClient = () => pool.connect();

/**
 * Test the database connection on startup.
 */
const testConnection = async () => {
  let client;
  try {
    client = await pool.connect();
    const result = await client.query('SELECT NOW() AS server_time, current_database() AS db_name');
    const { server_time, db_name } = result.rows[0];
    console.log(`[DB] Connected to "${db_name}" at ${server_time}`);
    return true;
  } catch (err) {
    console.error('[DB] Connection FAILED:', err.message);
    console.error('     Check DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD in .env');
    return false;
  } finally {
    if (client) client.release();
  }
};

module.exports = { query, getClient, testConnection, pool };