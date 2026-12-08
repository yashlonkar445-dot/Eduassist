/**
 * Eduassist Vercel Serverless Endpoint: /api/assist
 * Reads process.env.GEMINI_API_KEY on the server (never hardcoded in repo)
 * and forwards strictly alternating multi-turn conversation + context to Gemini.
 */

const { sanitizeLatexToUnicode } = require('../js/latex.js');

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

/**
 * Gemini generateContent requires `contents` to:
 * 1) Start with role 'user' (never 'model')
 * 2) Alternate cleanly between 'user' and 'model'
 * 3) End with the current 'user' prompt
 */
function buildGeminiContents(history, userPrompt, context) {
  const rawTurns = [];

  if (Array.isArray(history)) {
    history.slice(-12).forEach((item) => {
      if (!item || item.loading || item.isWelcome) return;
      const text = String(item.text || item.content || '').trim();
      if (!text) return;
      const role = item.role === 'ai' || item.role === 'assistant' || item.role === 'model' ? 'model' : 'user';
      rawTurns.push({ role, text });
    });
  }

  // Drop leading 'model' turns so conversation starts with 'user'
  while (rawTurns.length > 0 && rawTurns[0].role === 'model') {
    rawTurns.shift();
  }

  // Ensure the current prompt is the final 'user' turn
  const lastRaw = rawTurns[rawTurns.length - 1];
  if (!lastRaw || lastRaw.role !== 'user' || lastRaw.text !== userPrompt) {
    rawTurns.push({ role: 'user', text: userPrompt });
  }

  // Merge consecutive turns of the same role
  const merged = [];
  rawTurns.forEach((turn) => {
    const prev = merged[merged.length - 1];
    if (prev && prev.role === turn.role) {
      prev.text = `${prev.text}\n\n${turn.text}`;
    } else {
      merged.push({ role: turn.role, text: turn.text });
    }
  });

  const contextHeader =
    context && Object.keys(context).length
      ? `[Live Academic Context JSON]\n${JSON.stringify(context)}\n\n`
      : '';

  if (merged.length > 0 && contextHeader) {
    merged[0].text = `${contextHeader}${merged[0].text}`;
  }

  return merged.map((t) => ({
    role: t.role,
    parts: [{ text: t.text }]
  }));
}

async function handler(req, res) {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const {
      prompt = '',
      message = '',
      tab = 'assistant',
      role = 'student',
      history = [],
      context = {}
    } = body;

    const userPrompt = String(prompt || message || '').trim();
    if (!userPrompt) {
      return res.status(400).json({ error: 'Prompt is required.' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error('[/api/assist] Missing process.env.GEMINI_API_KEY');
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in server environment variables.',
        fallbackRecommended: true
      });
    }

    const systemInstruction = [
      `You are Eduassistant, an adaptive academic mentor inside Eduassist (Active Role: ${role}, Active Section: ${tab}).`,
      `Follow these rules strictly:`,
      `1. If the user asks for answers, solutions, or explanations to earlier mock test or practice questions, solve and answer those EXACT questions from the conversation history step-by-step. Do NOT switch to attendance or schedule advice.`,
      `2. If the user asks for a new or different mock test, generate fresh, non-repeating questions tailored to their requested subject (or weakest subject if unspecified), and do not repeat earlier questions from history.`,
      `3. If the user asks a follow-up question or asks for study resources/videos/books/explanations, answer that directly.`,
      `4. Only give attendance calculations, timetable/schedule plans, or CV bullet points when the user asks about them or triggers a section-specific diagnostic.`,
      `5. Ground scores, CGPA/SGPA, attendance percentages, and deadlines strictly in the provided Live Academic Context JSON.`,
      `6. Formatting rule: NEVER output raw LaTeX ($...$, $$...$$, \\(...\\), \\frac, \\sqrt). Always write clean plain Unicode math and engineering units (e.g., λ₁, x², π²/6, √(LC), ∠30°, Ω, µF, →, ×, ≥).`
    ].join('\n');

    const contents = buildGeminiContents(history, userPrompt, context);

    const upstream = await fetch(GEMINI_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }]
        },
        contents,
        generationConfig: {
          temperature: 0.65,
          maxOutputTokens: 1400
        }
      })
    });

    const rawText = await upstream.text();
    let data = {};
    try {
      data = JSON.parse(rawText);
    } catch {
      data = { rawText };
    }

    if (!upstream.ok) {
      const errMsg = data?.error?.message || `Gemini API error (${upstream.status})`;
      console.error('[/api/assist] Gemini upstream failure:', upstream.status, errMsg);
      return res.status(upstream.status).json({
        error: errMsg,
        status: upstream.status,
        fallbackRecommended: true
      });
    }

    const rawReply =
      data?.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || '')
        .join('')
        .trim() || '';

    if (!rawReply) {
      console.error('[/api/assist] Empty candidate returned by Gemini:', rawText.slice(0, 300));
      return res.status(502).json({
        error: 'Gemini returned an empty response.',
        fallbackRecommended: true
      });
    }

    const reply = sanitizeLatexToUnicode(rawReply);

    return res.status(200).json({
      reply,
      text: reply,
      model: 'gemini-3.5-flash-lite',
      source: 'gemini-server'
    });
  } catch (err) {
    console.error('[/api/assist] Unhandled error:', err);
    return res.status(500).json({
      error: err?.message || 'Unexpected server error.',
      fallbackRecommended: true
    });
  }
}

handler.sanitizeLatexToUnicode = sanitizeLatexToUnicode;
handler.buildGeminiContents = buildGeminiContents;

module.exports = handler;
