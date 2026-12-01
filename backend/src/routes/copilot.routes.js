// =============================================================================
// backend/src/routes/copilot.routes.js  (Phase 5 — hardened version)
// Adds fallback middleware so Copilot never crashes during demo.
// Replace your existing copilot.routes.js with this file.
// =============================================================================

const express = require('express');
const { authenticate } = require('../middleware/auth');
const { query: dbQuery } = require('../../config/db');
const { copilotWithFallback } = require('../middleware/fallback');
const { createError } = require('../middleware/errorHandler');

const router = express.Router();
router.use(authenticate);

// POST /api/copilot/chat
router.post('/chat', async (req, res, next) => {
  try {
    const { message, conversation_id } = req.body;
    if (!message?.trim()) throw createError(400, 'Message cannot be empty');
    if (message.length > 2000) throw createError(400, 'Message too long (max 2000 chars)');

    let convId  = conversation_id;
    let history = [];

    if (convId) {
      const histResult = await dbQuery(
        `SELECT role, content FROM ai_messages
         WHERE conversation_id = $1 ORDER BY created_at ASC`,
        [convId]
      );
      history = histResult.rows;
    } else {
      const convResult = await dbQuery(
        `INSERT INTO ai_conversations (user_id, session_title, started_at, last_message_at)
         VALUES ($1, $2, NOW(), NOW()) RETURNING conversation_id`,
        [req.user.userId, message.slice(0, 80)]
      );
      convId = convResult.rows[0].conversation_id;
    }

    // Uses fallback.js — never crashes even if OpenAI is down
    const result = await copilotWithFallback(message, history, req.user.userId);

    // Persist messages
    await dbQuery(
      `INSERT INTO ai_messages (conversation_id, role, content, tokens_used, model_used)
       VALUES ($1, 'user', $2, 0, $3)`,
      [convId, message, result.model_used]
    );
    await dbQuery(
      `INSERT INTO ai_messages (conversation_id, role, content, tokens_used, model_used)
       VALUES ($1, 'assistant', $2, $3, $4)`,
      [convId, result.reply, result.tokens_used, result.model_used]
    );
    await dbQuery(
      `UPDATE ai_conversations SET last_message_at = NOW() WHERE conversation_id = $1`,
      [convId]
    );

    res.json({
      conversation_id: convId,
      reply:           result.reply,
      intent:          result.intent,
      tokens_used:     result.tokens_used,
      _fallback:       result._fallback || false,
    });
  } catch (err) { next(err); }
});

// GET /api/copilot/conversations
router.get('/conversations', async (req, res, next) => {
  try {
    const result = await dbQuery(
      `SELECT conversation_id, session_title, started_at, last_message_at
       FROM ai_conversations
       WHERE user_id = $1 AND is_archived = FALSE
       ORDER BY last_message_at DESC LIMIT 20`,
      [req.user.userId]
    );
    res.json({ conversations: result.rows });
  } catch (err) { next(err); }
});

// GET /api/copilot/conversations/:id
router.get('/conversations/:id', async (req, res, next) => {
  try {
    const result = await dbQuery(
      `SELECT role, content, created_at FROM ai_messages
       WHERE conversation_id = $1 ORDER BY created_at ASC`,
      [req.params.id]
    );
    res.json({ conversation_id: req.params.id, messages: result.rows });
  } catch (err) { next(err); }
});

module.exports = router;
