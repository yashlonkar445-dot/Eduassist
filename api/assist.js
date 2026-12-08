/**
 * Eduassist Vercel Serverless Endpoint: /api/assist
 * Reads process.env.GEMINI_API_KEY and forwards structured academic context
 * to Google Gemini API (zero secrets stored in codebase).
 */

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent';

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function buildSystemInstruction(role, tab) {
  const roleDesc =
    role === 'teacher'
      ? 'You are Eduassistant, an academic co-pilot for a college professor managing CE, ECE, and Mech divisions.'
      : 'You are Eduassistant, an adaptive academic mentor for a college student.';

  const tabFocus = {
    attendance:
      'Focus on attendance recovery math (classes needed to reach 75% or target %), subject risk, and optimal leave planning.',
    performance:
      'Focus on SGPA/CGPA diagnostics, weakest subjects and exam gaps (UT1-UT4 out of 25, SEM1-SEM2 out of 50), targeted study material, and practice mock questions.',
    schedule:
      role === 'teacher'
        ? 'Focus on finding optimal extra-class slots by intersecting teacher and division timetables while strictly prioritizing student free slots.'
        : 'Focus on aligning self-study and library blocks with weak subjects from performance data and fitting personal activities without overload.',
    assignments:
      'Focus on prioritizing overdue and upcoming assignments by deadline urgency and academic weight.',
    achievements:
      'Focus on transforming certificates and awards into high-impact ATS resume bullet points, LinkedIn summaries, and interview talking points.',
    assistant:
      'Provide holistic academic prioritization across attendance, marks, timetable, assignments, and career achievements.'
  };

  return `${roleDesc} ${tabFocus[tab] || tabFocus.assistant}
Be concise, structured with clear bullet points and concrete numbers from the provided JSON context. Never invent scores or dates not present in the context.`;
}

module.exports = async function handler(req, res) {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server.',
      fallbackRecommended: true
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const { prompt, tab = 'assistant', role = 'student', context = {} } = body;

    if (!prompt || typeof prompt !== 'string') {
      return res.status(400).json({ error: 'Missing required "prompt" string.' });
    }

    const userMessage = [
      `Active Role: ${role}`,
      `Active Section: ${tab}`,
      `Live Academic Context (JSON):`,
      JSON.stringify(context, null, 2),
      ``,
      `User Request:`,
      prompt
    ].join('\n');

    const payload = {
      systemInstruction: {
        parts: [{ text: buildSystemInstruction(role, tab) }]
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userMessage }]
        }
      ],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 1024
      }
    };

    const upstream = await fetch(GEMINI_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(payload)
    });

    if (!upstream.ok) {
      const errText = await upstream.text();
      return res.status(upstream.status).json({
        error: `Gemini API error (${upstream.status})`,
        details: errText.slice(0, 400),
        fallbackRecommended: true
      });
    }

    const data = await upstream.json();
    const reply =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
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
      model: 'gemini-3.8-flash',
      source: 'gemini-server'
    });
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Unexpected server error.',
      fallbackRecommended: true
    });
  }
};
