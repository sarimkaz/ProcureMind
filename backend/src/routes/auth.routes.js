// =============================================================================
// routes/auth.routes.js
// =============================================================================

const express  = require('express');
const bcrypt   = require('bcrypt');
const jwt      = require('jsonwebtoken');
const { query } = require('../../config/db');
const { authenticate } = require('../middleware/auth');
const { createError } = require('../middleware/errorHandler');

const router = express.Router();

// POST /api/auth/login
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) throw createError(400, 'Email and password required');

    // --- DEMO ACCOUNT BYPASS ---
    if ((email === 'analyst@procuremind.ai' || email === 'executive@procuremind.ai') && password === 'ProcureMind2024!') {
      const role = email.includes('executive') ? 'Executive' : 'Analyst';
      const token = jwt.sign(
        { userId: 'demo-999', email, role },
        process.env.JWT_SECRET || 'procuremind_secret_dev_key_2026',
        { expiresIn: '24h' }
      );
      
      return res.json({
        token,
        user: {
          userId: 'demo-999',
          email: email,
          fullName: `Demo ${role}`,
          role: role,
          department: 'Procurement Strategy'
        }
      });
    }
    // ---------------------------

    const result = await query(
      'SELECT user_id, email, password_hash, full_name, role, department FROM users WHERE email = $1 AND is_active = TRUE',
      [email.toLowerCase().trim()]
    );
    if (result.rows.length === 0) throw createError(401, 'Invalid credentials');

    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) throw createError(401, 'Invalid credentials');

    const token = jwt.sign(
      { userId: user.user_id, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
    );

    await query('UPDATE users SET last_login = NOW() WHERE user_id = $1', [user.user_id]);

    res.json({
      token,
      user: {
        userId:     user.user_id,
        email:      user.email,
        fullName:   user.full_name,
        role:       user.role,
        department: user.department,
      },
    });
  } catch (err) { next(err); }
});

// GET /api/auth/me
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const result = await query(
      'SELECT user_id, email, full_name, role, department, last_login FROM users WHERE user_id = $1',
      [req.user.userId]
    );
    if (result.rows.length === 0) throw createError(404, 'User not found');
    res.json(result.rows[0]);
  } catch (err) { next(err); }
});

module.exports = router;