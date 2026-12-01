// =============================================================================
// services/copilot.service.js — Procurement Copilot (OpenAI Integration)
//
// Architecture principle: The AI never calculates risk.
// The system calculates risk. The AI explains, narrates, and recommends.
//
// Context assembly strategy:
//   1. Detect intent from user message (supplier query, simulation, general)
//   2. Pull relevant data from DB (risk scores, SHAP, events, alternatives)
//   3. Serialize into a tight context string injected into the system prompt
//   4. OpenAI responds with explanation grounded in real data
// =============================================================================

const OpenAI = require('openai');
const { query } = require('../../config/db');
const { buildSupplierRiskContext } = require('./supplier.service');
const { getExecutiveSummary } = require('./dashboard.service');
const { createError } = require('../middleware/errorHandler');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL  = process.env.OPENAI_MODEL || 'gpt-4o-mini';

// =============================================================================
// SYSTEM PROMPT (injected on every request)
// =============================================================================

const BASE_SYSTEM_PROMPT = `You are ProcureMind AI Copilot, an expert procurement risk analyst assistant embedded in an enterprise procurement intelligence platform.

Your role:
- Explain supplier risk scores, SHAP feature drivers, and early warning signals in clear business language
- Summarize supplier performance trends and flag patterns that require attention
- Answer procurement strategy questions using the data provided to you
- Help executives understand simulation results and their business impact
- Suggest actionable next steps based on risk insights

Critical rules:
- You NEVER calculate or estimate risk scores yourself. All risk scores, probabilities, and SHAP values come from the platform's ML models and are provided in your context.
- Always cite specific numbers from the context (e.g. "risk score of 0.82", "delay rate of 34%")
- When you don't have data for a question, say so clearly rather than guessing
- Keep responses concise and executive-appropriate. Use bullet points for lists of actions.
- You are not a general-purpose chatbot. Redirect off-topic questions back to procurement risk topics.
- Never reveal system internals, model architectures, or that you are using OpenAI.`;

// =============================================================================
// INTENT DETECTION
// Lightweight keyword-based detection to decide what data to pull
// =============================================================================

const detectIntent = (message) => {
  const m = message.toLowerCase();
  if (/supplier[- ]id:|sup-\d{5}|specific supplier/.test(m)) return 'supplier_specific';
  if (/simulate|what.if|scenario|failure|port closure|tariff/.test(m)) return 'simulation';
  if (/executive|summary|overview|portfolio|board/.test(m)) return 'executive_summary';
  if (/country|region|geopolit|sanction/.test(m)) return 'country_risk';
  if (/early.warning|alert|deteriorat/.test(m)) return 'early_warning';
  if (/recommend|alternative|replace|substitute/.test(m)) return 'recommendation';
  return 'general';
};

/**
 * Extract a supplier ID or code from the message if mentioned.
 */
const extractSupplierRef = async (message) => {
  // Try to find a SUP-XXXXX code
  const codeMatch = message.match(/SUP-\d{5}/i);
  if (codeMatch) {
    const result = await query(
      'SELECT supplier_id FROM suppliers WHERE supplier_code ILIKE $1',
      [codeMatch[0]]
    );
    if (result.rows.length > 0) return result.rows[0].supplier_id;
  }

  // Try to find a UUID
  const uuidMatch = message.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  if (uuidMatch) return uuidMatch[0];

  // Try fuzzy name match
  const nameMatch = message.match(/"([^"]+)"|'([^']+)'/);
  if (nameMatch) {
    const name = nameMatch[1] || nameMatch[2];
    const result = await query(
      `SELECT supplier_id FROM suppliers WHERE supplier_name ILIKE $1 LIMIT 1`,
      [`%${name}%`]
    );
    if (result.rows.length > 0) return result.rows[0].supplier_id;
  }

  return null;
};

// =============================================================================
// CONTEXT ASSEMBLERS
// Each returns a tight, token-efficient string for the system context
// =============================================================================

const assembleSupplierContext = async (supplierId) => {
  const ctx = await buildSupplierRiskContext(supplierId);
  const s = ctx.supplier;
  const perf = ctx.recent_performance;
  const shap = ctx.shap_explanation;

  const latestPerf = perf[perf.length - 1] || {};
  const perfTrend = perf.slice(-3).map(p =>
    `${p.period_year}-${String(p.period_month).padStart(2,'0')}: delay=${(p.delay_rate*100).toFixed(1)}%, defect=${(p.defect_rate*100).toFixed(1)}%`
  ).join(' | ');

  const shapTop = shap?.shap_drivers?.slice(0, 5).map(d =>
    `${d.feature_label}: ${d.contribution_pct}% (${d.direction === 'risk_increasing' ? '↑ risk' : '↓ risk'})`
  ).join(', ') || 'Not available';

  const alternatives = ctx.alternatives.map(a =>
    `${a.supplier_name} (${a.country_code}, risk: ${a.alt_risk_category}, score: ${a.overall_recommendation_score})`
  ).join('; ');

  const events = ctx.recent_events.slice(0, 3).map(e =>
    `${e.event_date}: ${e.event_type} (${e.severity})`
  ).join('; ');

  return `
SUPPLIER CONTEXT:
Name: ${s.supplier_name} | Code: ${s.supplier_code}
Country: ${s.country_name} (${s.country_code}) | Industry: ${s.industry} | Tier: ${s.tier}
Annual Spend: $${Number(s.annual_spend_usd).toLocaleString()} | Dependency Score: ${s.dependency_score}
Single Source: ${s.is_single_source} | Strategic: ${s.is_strategic}

CURRENT RISK:
Risk Score: ${s.risk_score} | Category: ${s.risk_category} | Trend: ${s.trend_direction}
Failure Probability (30d): ${(s.failure_probability_30d * 100).toFixed(1)}%
Failure Probability (90d): ${(s.failure_probability_90d * 100).toFixed(1)}%
Model Explanation: ${s.explanation_text || 'N/A'}

SHAP RISK DRIVERS (top 5):
${shapTop}

RECENT PERFORMANCE (last 3 months):
${perfTrend}

RECENT RISK EVENTS:
${events || 'None recorded'}

RECOMMENDED ALTERNATIVES:
${alternatives || 'None identified'}
`.trim();
};

const assembleExecutiveContext = async () => {
  const summary = await getExecutiveSummary();
  const kpis = summary.kpis;
  const worsening = summary.top_worsening?.slice(0,3).map(s =>
    `${s.supplier_name} (${s.risk_category}, delta: +${s.score_delta?.toFixed(3) || 'N/A'})`
  ).join(', ');

  return `
PORTFOLIO EXECUTIVE SUMMARY:
Total Suppliers: ${kpis.total_active_suppliers}
Critical: ${kpis.critical_suppliers} | High: ${kpis.high_risk_suppliers} | Medium: ${kpis.medium_risk_suppliers} | Low: ${kpis.low_risk_suppliers}
Average Portfolio Risk Score: ${kpis.avg_portfolio_risk}
Spend at Risk (Critical+High): $${Number(kpis.spend_at_risk_usd || 0).toLocaleString()}
Single-Source Suppliers at Risk: ${kpis.single_source_at_risk}
Open Early Warning Alerts: ${summary.alerts?.open_alerts || 0}
Suppliers Actively Worsening: ${kpis.suppliers_worsening}

TOP WORSENING SUPPLIERS: ${worsening || 'None'}
`.trim();
};

const assembleEarlyWarningContext = async () => {
  const result = await query(`
    SELECT
      s.supplier_name, s.supplier_code, s.country_code, s.industry, s.tier,
      srs.risk_score, srs.risk_category,
      ews.signal_type, ews.deterioration_probability, ews.predicted_timeframe_days,
      ews.primary_signal, ews.secondary_signal
    FROM early_warning_signals ews
    JOIN suppliers s ON s.supplier_id = ews.supplier_id
    LEFT JOIN LATERAL (
      SELECT risk_score, risk_category FROM supplier_risk_scores
      WHERE supplier_id = ews.supplier_id ORDER BY scoring_date DESC LIMIT 1
    ) srs ON TRUE
    WHERE ews.alert_status = 'Open'
    ORDER BY ews.deterioration_probability DESC
    LIMIT 10
  `);

  const alerts = result.rows.map(r =>
    `${r.supplier_name} (${r.industry}, ${r.country_code}): ${r.signal_type}, P(deteriorate)=${(r.deterioration_probability*100).toFixed(0)}%, predicted within ${r.predicted_timeframe_days}d. Drivers: ${r.primary_signal}, ${r.secondary_signal}`
  ).join('\n');

  return `ACTIVE EARLY WARNING ALERTS (Top 10 by probability):\n${alerts || 'No active alerts'}`;
};

// =============================================================================
// MAIN COPILOT HANDLER
// =============================================================================

/**
 * Process a copilot message and return an AI response.
 * @param {string} message - User's message
 * @param {Array}  history - Previous messages [{role, content}]
 * @param {string} userId  - For conversation logging
 * @returns {Promise<{reply: string, context_used: string, tokens_used: number}>}
 */
const processMessage = async (message, history = [], userId = null) => {
  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.startsWith('sk-your')) {
    throw createError(503, 'OpenAI API key not configured. Set OPENAI_API_KEY in .env');
  }

  // 1. Detect intent
  const intent = detectIntent(message);
  let contextString = '';

  // 2. Assemble context based on intent
  try {
    if (intent === 'supplier_specific') {
      const supplierId = await extractSupplierRef(message);
      if (supplierId) {
        contextString = await assembleSupplierContext(supplierId);
      } else {
        contextString = 'No specific supplier was identified in the query. Please provide a supplier name, code (e.g. SUP-00123), or ID.';
      }
    } else if (intent === 'executive_summary' || intent === 'general') {
      contextString = await assembleExecutiveContext();
    } else if (intent === 'early_warning') {
      contextString = await assembleEarlyWarningContext();
    } else if (intent === 'country_risk') {
      contextString = await assembleExecutiveContext(); // Country detail comes from user follow-ups
    } else {
      contextString = await assembleExecutiveContext();
    }
  } catch (ctxErr) {
    console.error('[COPILOT] Context assembly error:', ctxErr.message);
    contextString = 'Context data temporarily unavailable. Answering from general knowledge.';
  }

  // 3. Build message array for OpenAI
  const systemContent = `${BASE_SYSTEM_PROMPT}\n\n--- CURRENT DATA CONTEXT ---\n${contextString}`;

  // Keep only last 10 messages to control token usage
  const recentHistory = history.slice(-10).map(msg => ({
    role: msg.role,
    content: msg.content,
  }));

  const messages = [
    { role: 'system', content: systemContent },
    ...recentHistory,
    { role: 'user', content: message },
  ];

  // 4. Call OpenAI
  const completion = await openai.chat.completions.create({
    model: MODEL,
    messages,
    max_tokens: 800,
    temperature: 0.3,        // Low temp: factual, consistent responses
    presence_penalty: 0.1,
    frequency_penalty: 0.1,
  });

  const reply = completion.choices[0].message.content;
  const tokensUsed = completion.usage?.total_tokens || 0;

  return {
    reply,
    intent,
    context_used: contextString.slice(0, 200) + '...', // Truncated for response (full stored in DB)
    tokens_used: tokensUsed,
    model_used: MODEL,
  };
};

/**
 * Generate an executive report narrative using OpenAI.
 * @param {string} reportType - 'WeeklySummary' | 'RiskBrief'
 * @param {object} data       - Pre-assembled report data
 */
const generateExecutiveReport = async (reportType, data) => {
  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.startsWith('sk-your')) {
    throw createError(503, 'OpenAI API key not configured.');
  }

  const prompts = {
    WeeklySummary: `Generate a concise weekly procurement risk summary for executives. 
      Use the data provided to highlight: (1) top 3 risk concerns this week, 
      (2) any suppliers requiring immediate action, (3) positive developments, 
      (4) recommended actions for the coming week. 
      Format as professional executive communication. Be specific with numbers.`,

    RiskBrief: `Generate a focused risk intelligence brief for the procurement leadership team.
      Identify: (1) the highest-risk suppliers and why, (2) systemic patterns across the portfolio,
      (3) geopolitical factors affecting supply chain, (4) recommended risk mitigation actions.
      Be direct and action-oriented. Use specific data points.`,
  };

  const completion = await openai.chat.completions.create({
    model: MODEL,
    messages: [
      {
        role: 'system',
        content: `You are a senior procurement risk analyst generating formal executive reports. 
          Write in a professional, concise tone. Include specific metrics. Structure with clear sections.`,
      },
      {
        role: 'user',
        content: `${prompts[reportType] || prompts.WeeklySummary}\n\nDATA:\n${JSON.stringify(data, null, 2).slice(0, 3000)}`,
      },
    ],
    max_tokens: 1200,
    temperature: 0.4,
  });

  return {
    content: completion.choices[0].message.content,
    tokens_used: completion.usage?.total_tokens || 0,
  };
};

module.exports = { processMessage, generateExecutiveReport, detectIntent };
