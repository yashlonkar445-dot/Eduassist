/**
 * Eduassist Vercel Serverless Endpoint: /api/assist
 * Reads process.env.GEMINI_API_KEY on the server (never hardcoded in repo)
 * and forwards multi-turn conversation + live academic context to Gemini.
 */

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

module.exports = async function handler(req, res) {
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
      return res.status(503).json({
        error: 'Missing GEMINI_API_KEY on server.',
        fallbackRecommended: true
      });
    }

    const systemInstruction = [
      `You are Eduassistant, an adaptive academic mentor inside Eduassist (Active Role: ${role}, Active Section: ${tab}).`,
      `Follow these rules strictly:`,
      `1. If the user asks for answers, solutions, or explanations to earlier mock test or practice questions, solve and answer those EXACT questions from the conversation history step-by-step. Do NOT switch to attendance or schedule advice.`,
      `2. If the user asks for a new or different mock test, generate fresh, non-repeating questions tailored to their requested subject (or weakest subject if unspecified), and do not repeat earlier questions from history.`,
      `3. Only give attendance calculations, timetable/schedule plans, or CV bullet points when the user asks about them or triggers a section-specific diagnostic.`,
      `4. Always ground scores, CGPA/SGPA, attendance percentages, and deadlines strictly in the provided Student/Faculty Context JSON.`
    ].join('\n');

    const recentHistory = Array.isArray(history) ? history.slice(-10) : [];
    const contents = [];

    // Prepend live academic context in the first user turn
    const contextHeader = Object.keys(context).length
      ? `[Live Academic Context JSON]\n${JSON.stringify(context)}\n\n`
      : '';

    recentHistory.forEach((item, idx) => {
      const text = String(item.text || item.content || '').trim();
      if (!text || item.loading) return;
      const geminiRole = item.role === 'ai' || item.role === 'assistant' ? 'model' : 'user';
      contents.push({
        role: geminiRole,
        parts: [{ text: idx === 0 && geminiRole === 'user' ? `${contextHeader}${text}` : text }]
      });
    });

    // Ensure current prompt is the final user turn (avoid duplicating if already in history)
    const lastContent = contents[contents.length - 1];
    if (
      !lastContent ||
      lastContent.role !== 'user' ||
      !lastContent.parts[0].text.endsWith(userPrompt)
    ) {
      const prefix = contents.length === 0 ? contextHeader : '';
      contents.push({
        role: 'user',
        parts: [{ text: `${prefix}${userPrompt}` }]
      });
    } else if (contents.length === 1 && contextHeader && !lastContent.parts[0].text.startsWith('[')) {
      lastContent.parts[0].text = `${contextHeader}${lastContent.parts[0].text}`;
    }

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
          maxOutputTokens: 1200
        }
      })
    });

    const data = await upstream.json();
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: data?.error?.message || `Gemini API error (${upstream.status})`,
        fallbackRecommended: true
      });
    }

    const reply =
      data?.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || '')
        .join('')
        .trim() || '';

    if (!reply) {
      return res.status(502).json({
        error: 'Empty response returned by Gemini.',
        fallbackRecommended: true
      });
    }

    return res.status(200).json({
      reply,
      text: reply,
      model: 'gemini-2.5-flash',
      source: 'gemini-server'
    });
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Unexpected server error.',
      fallbackRecommended: true
    });
  }
};
